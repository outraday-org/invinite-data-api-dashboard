import type { V2Instrument } from "@/lib/api/types";

/**
 * The instrument hits in the order a typed name means them: the exact ticker first, then names that start with the text
 * ("apple" → Apple Inc. before the leveraged AAPL ETFs), listed before delisted, stocks before funds; the API's order
 * otherwise (stable).
 */
export function rankInstruments<
    T extends Pick<V2Instrument, "is_active" | "name" | "symbol" | "type">,
>(query: string, instruments: ReadonlyArray<T>): Array<T> {
    const text = query.trim().toLowerCase();

    const score = (instrument: T) => [
        instrument.symbol.toLowerCase() === text ? 0 : 1,
        (instrument.name ?? "").toLowerCase().startsWith(text) ? 0 : 1,
        instrument.is_active ? 0 : 1,
        instrument.type === "stock" ? 0 : 1,
    ];

    return instruments
        .map((instrument, index) => ({
            index,
            instrument,
            score: score(instrument),
        }))
        .sort((a, b) => {
            for (let i = 0; i < a.score.length; i += 1) {
                if (a.score[i] !== b.score[i]) return a.score[i] - b.score[i];
            }

            return a.index - b.index;
        })
        .map((entry) => entry.instrument);
}
