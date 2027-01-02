import type { V2InsiderTrade } from "@/lib/api/types";

export type InsiderDayActivity = {
    bought: number;
    id: string;
    name: string;
    sold: number;
};

export type InsiderHistoryPoint = {
    bought: number;
    cumulative: number;
    day: null | string;
    insiders: Array<InsiderDayActivity>;
    sold: number;
};

export type InsiderBarPoint = InsiderHistoryPoint & { values: Record<string, number> };

/** Per-owner signed daily quantities and running balances for stacked bars; the total line remains authoritative. */
export function insiderBarHistory(points: ReadonlyArray<InsiderHistoryPoint>) {
    const owners = new Map<string, { id: string; name: string }>();

    for (const point of points) {
        for (const owner of point.insiders) owners.set(owner.id, { id: owner.id, name: owner.name });
    }

    const ordered = [...owners.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

    const balances = new Map<string, number>();

    const bars: Array<InsiderBarPoint> = points.map((point) => {
        const values: Record<string, number> = {};

        const activity = new Map(point.insiders.map(owner => [owner.id, owner]));

        for (const owner of ordered) {
            const day = activity.get(owner.id);

            const bought = day?.bought ?? 0;

            const sold = day?.sold ?? 0;

            const balance = (balances.get(owner.id) ?? 0) + bought - sold;

            balances.set(owner.id, balance);

            values[`bought:${owner.id}`] = bought;

            values[`disposed:${owner.id}`] = -sold;

            values[`net:${owner.id}`] = balance;
        }

        return { ...point, values };
    });

    return { owners: ordered, points: bars };
}

function validDay(day: null | string): day is string {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;

    const date = new Date(`${day}T00:00:00Z`);

    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

/** One share class of the loaded trades; `key` is the row's `share_class`, "" where the filed title names none. */
export type InsiderShareClass = { key: string; label: string; value: number };

/** A derivative row without a share class is an option, warrant or convertible: its quantity is no shares. */
const isShares = (row: V2InsiderTrade): boolean => !row.is_derivative || Boolean(row.share_class);

const isTrade = (row: V2InsiderTrade): boolean => row.kind === "purchase" || row.kind === "sale";

const isPlottable = (row: V2InsiderTrade): boolean => validDay(row.transaction_date) && Number.isFinite(row.shares) && row.shares >= 0;

/** One row per trade: rows with the same `trade_id` are one trade reported by several owners (the API's rule). */
const oneRowPerTrade = (rows: ReadonlyArray<V2InsiderTrade>): Array<V2InsiderTrade> => [...new Map(rows.map(row => [row.trade_id, row])).values()];

/** The classes traded in the loaded rows, the one with the largest dollar value first. */
export function insiderShareClasses(loaded: ReadonlyArray<V2InsiderTrade>): Array<InsiderShareClass> {
    const rows = oneRowPerTrade(loaded);

    const values = new Map<string, number>();

    for (const row of rows) {
        if (!isTrade(row) || !isShares(row) || !isPlottable(row)) continue;

        const key = row.share_class ?? "";

        values.set(key, (values.get(key) ?? 0) + (row.total ?? row.shares * (row.share_price ?? 0)));
    }

    return [...values]
        .map(([key, value]) => ({ key, label: key || "Other shares", value }))
        .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/**
 * The loaded rows' open-market purchases (`bought`) and sales (`sold`), ordered by actual transaction day rather than
 * filing day. Grants, exercises, gifts and the other kinds are not trades: counted in `otherCount`, never plotted.
 * Share counts of different classes are never added: one class is plotted (`shareClass`, else the largest by value),
 * the rest is counted in `otherClassCount`. Options, warrants and convertibles are counted in `notSharesCount`.
 */
export function insiderTradeHistory(loaded: ReadonlyArray<V2InsiderTrade>, shareClass?: string) {
    const rows = oneRowPerTrade(loaded);

    const jointCount = loaded.length - rows.length;

    const classes = insiderShareClasses(rows);

    const selected = classes.find(one => one.key === shareClass)?.key ?? classes[0]?.key;

    const days = new Map<string, Map<string, InsiderDayActivity>>();

    let plottedCount = 0;

    let otherClassCount = 0;

    let notSharesCount = 0;

    let otherCount = 0;

    for (const row of rows) {
        if (row.kind !== "purchase" && row.kind !== "sale") {
            otherCount++;

            continue;
        }

        if (!isShares(row)) {
            notSharesCount++;

            continue;
        }

        if (!validDay(row.transaction_date) || !Number.isFinite(row.shares) || row.shares < 0) continue;

        if ((row.share_class ?? "") !== selected) {
            otherClassCount++;

            continue;
        }

        const owners = days.get(row.transaction_date) ?? new Map<string, InsiderDayActivity>();

        const id = row.owner_cik || row.reporting_person_name;

        const owner = owners.get(id) ?? { bought: 0, id, name: row.reporting_person_name || "Unnamed insider", sold: 0 };

        if (row.kind === "purchase") owner.bought += row.shares;
        else owner.sold += row.shares;

        owners.set(id, owner);

        days.set(row.transaction_date, owners);

        plottedCount++;
    }

    const points: Array<InsiderHistoryPoint> = [];

    let cumulative = 0;

    if (days.size) points.push({ bought: 0, cumulative: 0, day: null, insiders: [], sold: 0 });

    for (const day of [...days.keys()].sort()) {
        const insiders = [...(days.get(day)?.values() ?? [])].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

        const bought = insiders.reduce((sum, owner) => sum + owner.bought, 0);

        const sold = insiders.reduce((sum, owner) => sum + owner.sold, 0);

        cumulative += bought - sold;

        points.push({ bought, cumulative, day, insiders, sold });
    }

    const skippedCount = rows.length - plottedCount - otherCount - otherClassCount - notSharesCount;

    return { classes, jointCount, notSharesCount, otherClassCount, otherCount, plottedCount, points, selected, skippedCount };
}
