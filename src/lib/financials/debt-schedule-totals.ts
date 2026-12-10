/**
 * The chart and the total of ONE printed debt maturity table (pure; the Financials "Debt schedules" tab). Never across
 * tables: each table has its own scope, basis and unit.
 *
 * - Rows added: the filer's own category rows that no other row sits under (`parent_label`). A `reported_subtotal` row
 *   and a parent row restate their children, so adding them would count the same debt twice.
 * - Buckets: in printed order, the remainder ("Thereafter") last; a printed "Total" column is never a bucket.
 * - Exact decimal arithmetic (BigInt over the decimal strings); a float only sizes the bars.
 * - A printed dash is no amount: a bucket printed only as dashes has no bar and reads "—"; a total over dashes says so.
 * - No total when it would not be the real total: a table read only in part, a table without a remainder bucket (the
 *   five tagged years alone leave later maturities out), a row that does not print every bucket,
 *   buckets that overlap (a range and a year inside it, two remainders, a rolling bucket beside calendar years), or a
 *   table with nothing to add. The reason is returned instead.
 */
import type { V2DebtScheduleFiling, V2DebtScheduleRow, V2DebtScheduleTable } from "@/lib/api/types";

import { DASH } from "@/lib/format";

import { debtScheduleDisplayExponent, shiftDecimal } from "./debt-schedules";

type ExactDecimal = { digits: bigint; scale: number };

function parseDecimal(value: string): ExactDecimal {
    const [whole, fraction = ""] = value.split(".");

    return { digits: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

function addDecimals(values: ReadonlyArray<string>): string {
    const parsed = values.map(parseDecimal);

    const scale = Math.max(0, ...parsed.map(value => value.scale));

    const sum = parsed.reduce((total, value) => total + value.digits * 10n ** BigInt(scale - value.scale), 0n);

    const negative = sum < 0n;

    const digits = (negative ? -sum : sum).toString().padStart(scale + 1, "0");

    const text = scale === 0 ? digits : `${digits.slice(0, digits.length - scale)}.${digits.slice(digits.length - scale)}`;

    return negative ? `-${text}` : text;
}

/** One bar of the chart: a printed bucket and the sum of the added rows in it. */
export type DebtScheduleBar = {
    /** Exact sum in the currency (decimal string); null = no amount (dashes only, or not printed in every row). */
    amount: null | string;
    label: string;
    state: "amount" | "dash" | "missing";
    /** The amount in the table's unit ("9,991"), "—" for dashes only, "n/a" when a row does not print the bucket. */
    text: string;
    /** Bar height in the table's unit (a float, geometry only); null = no bar. */
    value: null | number;
};

export type DebtScheduleTotal
    = | { amount: string; dashes: boolean; kind: "total"; text: string }
        | { kind: "none"; reason: string };

export type DebtScheduleSummary = { bars: Array<DebtScheduleBar>; total: DebtScheduleTotal };

const TOTAL_COLUMN = /^\s*total\b/iu;

const YEAR = /\b(\d{4})\b/u;

const RANGE = /\b(\d{4})\s*[-–—]\s*(\d{2,4})\b/u;

/** The rows whose amounts add up: categories that are neither a subtotal nor another row's parent. */
export function debtScheduleAddedRows(rows: ReadonlyArray<V2DebtScheduleRow>): Array<V2DebtScheduleRow> {
    const parents = new Set(rows.map(row => row.parent_label).filter((label): label is string => label !== null));

    return rows.filter(row => row.kind === "reported_category" && (row.label === null || !parents.has(row.label)));
}

/** The bucket columns to chart and add: printed order, remainders last, a printed "Total" column left out. */
function chartColumns(rows: ReadonlyArray<V2DebtScheduleRow>): Array<{ kind: string; label: string }> {
    const columns: Array<{ kind: string; label: string }> = [];

    for (const row of rows) {
        for (const bucket of row.buckets) {
            if (!TOTAL_COLUMN.test(bucket.label) && !columns.some(column => column.label === bucket.label)) columns.push({ kind: bucket.kind, label: bucket.label });
        }
    }

    return [...columns.filter(column => column.kind !== "thereafter"), ...columns.filter(column => column.kind === "thereafter")];
}

/** Whether two buckets could cover the same debt (so their sum would count it twice). */
function bucketsOverlap(columns: ReadonlyArray<{ kind: string; label: string }>): boolean {
    if (columns.filter(column => column.kind === "thereafter").length > 1) return true;

    const rolling = columns.some(column => column.kind === "rolling");

    const calendar = columns.some(column => column.kind !== "rolling" && column.kind !== "thereafter");

    if (rolling && calendar) return true;

    const spans: Array<[number, number]> = [];

    for (const column of columns) {
        if (column.kind === "printed_range") {
            const match = RANGE.exec(column.label);

            if (!match) return true;

            const from = Number(match[1]);

            const toText = match[2];

            const to = toText.length === 2 ? Math.floor(from / 100) * 100 + Number(toText) : Number(toText);

            spans.push([from, to]);
        }
        else if (column.kind === "fiscal_year" || column.kind === "printed_year") {
            const match = YEAR.exec(column.label);

            if (!match) return true;

            spans.push([Number(match[1]), Number(match[1])]);
        }
    }

    return spans.some(([from, to], index) => spans.some(([otherFrom, otherTo], other) => other !== index && from <= otherTo && otherFrom <= to));
}

/**
 * The chart bars and the total of one printed table (`status` = its filing's status: a partial read gives bars but no
 * total).
 */
export function debtScheduleSummary(table: V2DebtScheduleTable, status: V2DebtScheduleFiling["status"]): DebtScheduleSummary {
    const rows = debtScheduleAddedRows(table.rows);

    const columns = chartColumns(rows);

    const exponent = debtScheduleDisplayExponent(table);

    const bars = columns.map((column): DebtScheduleBar => {
        const cells = rows.map(row => row.buckets.find(bucket => bucket.label === column.label));

        if (cells.some(cell => cell === undefined)) return { amount: null, label: column.label, state: "missing", text: "n/a", value: null };

        const amounts = cells.flatMap(cell => (cell && cell.amount_status === "reported" && cell.amount !== null ? [cell.amount] : []));

        if (amounts.length === 0) return { amount: null, label: column.label, state: "dash", text: DASH, value: null };

        const amount = addDecimals(amounts);

        const text = shiftDecimal(amount, exponent);

        return { amount, label: column.label, state: "amount", text, value: Number(text.replaceAll(",", "")) };
    });

    const amounts = bars.flatMap(bar => (bar.amount === null ? [] : [bar.amount]));

    const missing = bars.some(bar => bar.state === "missing");

    // A dash anywhere in the added cells: the total says those cells add no amount.
    const dashes = rows.some(row => row.buckets.some(bucket => !TOTAL_COLUMN.test(bucket.label) && bucket.amount_status === "dash"));

    const total = ((): DebtScheduleTotal => {
        if (status === "partial") return { kind: "none", reason: "No total: the table was read only in part, so a sum could miss amounts." };

        if (rows.length === 0 || columns.length === 0) return { kind: "none", reason: "No total: the table has no rows of amounts to add." };

        if (missing) return { kind: "none", reason: "No total: not every row prints every bucket, so a sum would be incomplete." };

        if (!columns.some(column => column.kind === "thereafter")) return { kind: "none", reason: "No total: the table prints no remainder bucket (Thereafter), so later maturities are not in it." };

        if (bucketsOverlap(columns)) return { kind: "none", reason: "No total: some buckets overlap, so adding them could count the same debt twice." };

        if (amounts.length === 0) return { kind: "none", reason: "No total: the table prints no amounts." };

        const amount = addDecimals(amounts);

        return { amount, dashes, kind: "total", text: shiftDecimal(amount, exponent) };
    })();

    return { bars, total };
}
