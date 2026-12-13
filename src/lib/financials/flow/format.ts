import { formatNumber } from "@/lib/format";

/** Preserve the served number's significant digits; no fixed decimal limit may turn a nonzero amount into zero. */
export function formatFlowAmount(value: number, currency: string): string {
    const precision = { maximumSignificantDigits: 21, minimumFractionDigits: 0 };

    if (!currency) return formatNumber(value, precision);

    try {
        return formatNumber(value, { ...precision, currency, style: "currency" });
    }
    catch (error) {
        if (!(error instanceof RangeError)) throw error;

        return formatNumber(value, precision);
    }
}
