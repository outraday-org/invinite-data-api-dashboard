export const INDICATOR_PRESETS = ["priceMovement", "volume", "rangeHighLow"] as const;
export type IndicatorPreset = (typeof INDICATOR_PRESETS)[number];

export function isIndicatorPreset(value: string): value is IndicatorPreset {
    return INDICATOR_PRESETS.some(preset => preset === value);
}

const ROC_MAX_BARS = 500;

const TRADING_DAYS_PER_WEEK = 5;

const RANGE_MAX_WEEKS = 520;

export type IndicatorPresetSettings
    = | { preset: "priceMovement"; direction: "fall" | "rise"; magnitudePct: number; bars: number }
        | { preset: "rangeHighLow"; direction: "high" | "low"; lookbackWeeks: number }
        | { preset: "volume"; comparator: "crossing" | "crossing_down" | "crossing_up"; value: number };

const integerIn = (value: number, max: number): boolean => Number.isInteger(value) && value >= 1 && value <= max;

/** A compiled preset is an ordinary Indicator comparator, not a wire discriminator. */
export function indicatorPresetCondition(settings: IndicatorPresetSettings) {
    switch (settings.preset) {
        case "priceMovement": {
            const { bars, direction, magnitudePct } = settings;

            if (!integerIn(bars, ROC_MAX_BARS) || !Number.isFinite(magnitudePct) || magnitudePct <= 0) return null;

            return {
                comparator: direction === "rise" ? "crossing_up" : "crossing_down",
                lhs: {
                    indicator_id: "roc",
                    kind: "indicator",
                    label: `% change (${bars} bars)`,
                    params: { length: bars, source: "close" },
                    series_key: "roc",
                },
                rhs: { kind: "value", value: direction === "rise" ? magnitudePct : -magnitudePct },
            };
        }
        case "rangeHighLow": {
            const { direction, lookbackWeeks } = settings;

            if (!integerIn(lookbackWeeks, RANGE_MAX_WEEKS)) return null;

            return {
                comparator: direction === "high" ? "crossing_up" : "crossing_down",
                lhs: { kind: "price", source: "close" },
                rhs: {
                    indicator_id: "donchian",
                    kind: "indicator",
                    label: `${lookbackWeeks}-week ${direction}`,
                    params: { length: lookbackWeeks * TRADING_DAYS_PER_WEEK, offset: 1 },
                    series_key: direction === "high" ? "upper" : "lower",
                },
            };
        }
        case "volume":
            if (!Number.isFinite(settings.value) || settings.value < 0) return null;

            return {
                comparator: settings.comparator,
                lhs: { kind: "volume" },
                rhs: { kind: "value", value: settings.value },
            };
    }
}

const record = (value: unknown): Record<string, unknown> | undefined =>
    value !== null && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value))
        : undefined;

function sameJson(left: unknown, right: unknown): boolean {
    if (left === right) return true;

    const a = record(left);

    const b = record(right);

    return (
        a !== undefined
        && b !== undefined
        && Object.keys(a).length === Object.keys(b).length
        && Object.keys(a).every(key => Object.hasOwn(b, key) && sameJson(a[key], b[key]))
    );
}

/** Match by exact re-encoding. An explicit filter, extra key, or changed label belongs to generic Indicator. */
export function indicatorPresetOf(raw: Readonly<Record<string, unknown>>): IndicatorPresetSettings | null {
    if (Object.hasOwn(raw, "filters") || Object.hasOwn(raw, "template")) return null;

    const condition = record(raw.condition);

    const lhs = record(condition?.lhs);

    const rhs = record(condition?.rhs);

    if (!condition || !lhs || !rhs) return null;

    const { comparator } = condition;

    const directional = comparator === "crossing_up" || comparator === "crossing_down";

    let candidate: IndicatorPresetSettings | undefined;

    const bars = record(lhs.params)?.length;

    const length = record(rhs.params)?.length;

    if (lhs.indicator_id === "roc" && directional && typeof bars === "number" && typeof rhs.value === "number") {
        candidate = {
            bars,
            direction: comparator === "crossing_up" ? "rise" : "fall",
            magnitudePct: Math.abs(rhs.value),
            preset: "priceMovement",
        };
    }
    else if (lhs.kind === "volume" && (directional || comparator === "crossing") && typeof rhs.value === "number") {
        candidate = { comparator, preset: "volume", value: rhs.value };
    }
    else if (rhs.indicator_id === "donchian" && raw.interval === "1d" && directional && typeof length === "number") {
        candidate = {
            direction: comparator === "crossing_up" ? "high" : "low",
            lookbackWeeks: length / TRADING_DAYS_PER_WEEK,
            preset: "rangeHighLow",
        };
    }

    return candidate && sameJson(condition, indicatorPresetCondition(candidate)) ? candidate : null;
}
