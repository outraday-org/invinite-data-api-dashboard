import type { V2InsiderTrade, V2PoliticianSide, V2ReturnHorizon, V2ReturnsAfter } from "@/lib/api/types";

import { DASH } from "@/lib/format";

/** The horizons of `returns_after`, in the order the table's selector shows them. */
export const RETURN_HORIZONS: ReadonlyArray<{ label: string; value: V2ReturnHorizon }> = [
    { label: "1M", value: "m1" },
    { label: "3M", value: "m3" },
    { label: "6M", value: "m6" },
    { label: "1Y", value: "y1" },
];

export const DEFAULT_RETURN_HORIZON: V2ReturnHorizon = "m3";

/** The wording of one horizon in a sentence ("3 months"). */
export const HORIZON_WORDS: Record<V2ReturnHorizon, string> = { m1: "1 month", m3: "3 months", m6: "6 months", y1: "12 months" };

/**
 * The reading of a trade for the colour of its returns: a purchase is good when the price rose (and beat SPY); a SALE is
 * good when the price FELL afterwards (the seller got out before it), so the sign flips. null = no reading (an exchange,
 * an insider code other than P / S): such a row shows "—".
 */
export type TradeStance = "purchase" | "sale";

export const politicianStance = (side: V2PoliticianSide): null | TradeStance => (side === "purchase" ? "purchase" : side === "exchange" ? null : "sale");

/** Only the open-market codes carry returns (Data API 19.6.0): P purchase, S sale. */
export const insiderStance = (trade: Pick<V2InsiderTrade, "coding_code">): null | TradeStance => (trade.coding_code === "P" ? "purchase" : trade.coding_code === "S" ? "sale" : null);

export type ReturnTone = "bad" | "flat" | "good";

/** Green for a good outcome, red for a bad one (see `TradeStance`); a value of exactly 0 is flat. */
export function returnTone(value: null | number | undefined, stance: null | TradeStance): null | ReturnTone {
    if (value === null || value === undefined || !Number.isFinite(value) || stance === null) return null;

    if (value === 0) return "flat";

    return (value > 0) === (stance === "purchase") ? "good" : "bad";
}

/** "+4.2%" / "−1.3%" (a real minus sign); null → "—". */
export function formatReturn(value: null | number | undefined, digits = 1): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return DASH;

    const text = `${Math.abs(value * 100).toFixed(digits)}%`;

    if (value === 0 || Number(text.slice(0, -1)) === 0) return text;

    return `${value > 0 ? "+" : "−"}${text}`;
}

/** The four numbers a table shows at one horizon; every field null when the trade has no `returns_after`. */
export function returnsAt(returns: null | undefined | V2ReturnsAfter, horizon: V2ReturnHorizon) {
    return {
        excessFiled: returns?.excess_from_filed_date[horizon] ?? null,
        excessTrade: returns?.excess_from_trade_date[horizon] ?? null,
        fromFiled: returns?.from_filed_date[horizon] ?? null,
        fromTrade: returns?.from_trade_date[horizon] ?? null,
    };
}

/** The sentence under a returns table / in a tooltip: how a sale is read. */
export const SALE_READING_TEXT = "After a sale a falling price is the good outcome (green): the seller got out before the drop. After a purchase a rising price is green. “vs SPY” is the return minus SPY's over the same days.";
