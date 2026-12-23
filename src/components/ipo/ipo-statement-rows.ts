/**
 * Offering-scoped statement row identity and exact decimal-string display adapter for pre-IPO registration statements.
 *
 * - Never converts `fact.value` through lossy IEEE 754 `Number(...)`: all scaling, rounding, sign, zero, and
 *   grouping operations operate directly on exact decimal strings and `BigInt`.
 * - Aligns rows within an offering strictly by proven identity (`metric_id` in standardized basis; `concept` in
 *   as-reported basis, qualified by unit kind, currency/unit, parent attribution, share class, and cash boundary),
 *   never by printed caption alone. Ambiguous duplicates in any period stay separate and are never summed.
 * - Marks `isTotal` only when proved (never guessed from caption text).
 */
import type {
    ReportedScale,
    ReportedStatementScales,
    ReportedUnitKind,
} from "@/components/financials-presentation/reported-format";
import type {
    V2IpoFinancialFact,
    V2IpoFinancialPeriod,
    V2UnitKind,
} from "@/lib/api/types";

import { resolveReportedUnitKind } from "@/components/financials-presentation/reported-format";
import { formatDay } from "@/lib/format";

export type ParsedDecimal = {
    fracDigits: string;
    intDigits: string;
    isZero: boolean;
    negative: boolean;
    raw: string;
};

export type FormattedIpoValue = {
    /** Exact unscaled string with grouping commas (no precision lost). */
    exactText: string;
    /** True when the table is scaled but this nonzero cell stayed unscaled to avoid rounding to 0.00. */
    isUnscaledFallback: boolean;
    /** Display text for the statement table cell. */
    text: string;
};

export type IpoStatementRow = {
    concept: string;
    currency: null | string;
    factByPeriod: Map<number, V2IpoFinancialFact>;
    /** True only when proved by explicit structure/proof, never inferred from caption text. */
    isTotal: boolean;
    key: string;
    label: string;
    metricId: null | string;
    /** Prior captions observed on this same proven identity across filings/periods. */
    previousLabels: Array<string>;
    unit: string;
    unitKind: ReportedUnitKind;
};

export type IpoFilingOption = {
    accession: string;
    filedAt: string;
    form: V2IpoFinancialPeriod["source"]["form"];
    kind: V2IpoFinancialPeriod["source"]["kind"];
};

const DECIMAL_PATTERN = /^([+-]?)(\d+)(?:\.(\d+))?$/u;

const MILLION_THRESHOLD = 100_000_000n;

const THOUSAND_THRESHOLD = 100_000n;

/** Parse a finite signed decimal string without `Number(...)` conversion; returns null for non-decimal strings. */
export function parseDecimalString(raw: string): null | ParsedDecimal {
    const trimmed = raw.trim();

    const match = DECIMAL_PATTERN.exec(trimmed);

    if (!match) return null;

    const [, sign, rawInt, rawFrac = ""] = match;

    const intDigits = rawInt.replace(/^0+(?=\d)/u, "");

    const isZero = /^0+$/u.test(intDigits) && /^0*$/u.test(rawFrac);

    return {
        fracDigits: rawFrac,
        intDigits,
        isZero,
        negative: sign === "-" && !isZero,
        raw: trimmed,
    };
}

function addGroupingCommas(intDigits: string): string {
    return intDigits.replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
}

/** Format an exact decimal string with grouping commas, preserving every fractional digit and negative sign. */
export function formatIpoExactValue(raw: string): string {
    const parsed = parseDecimalString(raw);

    if (!parsed) return raw.trim();

    if (parsed.isZero) {
        return parsed.fracDigits.length > 0 ? `0.${parsed.fracDigits}` : "0";
    }

    const grouped = addGroupingCommas(parsed.intDigits);

    const sign = parsed.negative ? "-" : "";

    return parsed.fracDigits.length > 0 ? `${sign}${grouped}.${parsed.fracDigits}` : `${sign}${grouped}`;
}

/**
 * Exact base-10 shift and half-to-even rounding using `BigInt` only (zero floating-point arithmetic).
 * Shifts `parsed` left by `-shiftDigits` (dividing by `10^shiftDigits`) and rounds to `targetFracDigits`.
 */
function shiftAndRoundHalfEven(
    parsed: ParsedDecimal,
    shiftDigits: number,
    targetFracDigits: number,
): { fracDigits: string; intDigits: string; isZero: boolean } {
    const combined = `${parsed.intDigits}${parsed.fracDigits}`;

    const totalDecPlaces = parsed.fracDigits.length + shiftDigits;

    // We want to round combined * 10^(-totalDecPlaces) to `targetFracDigits` decimal places.
    const dropDigits = totalDecPlaces - targetFracDigits;

    let scaledInt: bigint;

    if (dropDigits <= 0) {
        scaledInt = BigInt(combined) * (10n ** BigInt(-dropDigits));
    }
    else {
        const padded = combined.padStart(dropDigits + 1, "0");

        const keepPart = padded.slice(0, padded.length - dropDigits);

        const droppedPart = padded.slice(padded.length - dropDigits);

        let quotient = BigInt(keepPart);

        const firstDropped = Number(droppedPart[0]);

        const restNonZero = /[1-9]/u.test(droppedPart.slice(1));

        if (firstDropped > 5 || (firstDropped === 5 && (restNonZero || quotient % 2n === 1n))) {
            quotient += 1n;
        }

        scaledInt = quotient;
    }

    if (scaledInt === 0n) {
        return {
            fracDigits: targetFracDigits > 0 ? "0".repeat(targetFracDigits) : "",
            intDigits: "0",
            isZero: true,
        };
    }

    const digits = scaledInt.toString();

    if (targetFracDigits === 0) {
        return { fracDigits: "", intDigits: digits, isZero: false };
    }

    const padded = digits.padStart(targetFracDigits + 1, "0");

    const intPart = padded.slice(0, padded.length - targetFracDigits);

    const fracPart = padded.slice(padded.length - targetFracDigits);

    return { fracDigits: fracPart, intDigits: intPart, isZero: false };
}

function trimTrailingZeros(frac: string, minDigits = 0): string {
    let end = frac.length;

    while (end > minDigits && frac[end - 1] === "0") end -= 1;

    return frac.slice(0, end);
}

function selectBigIntScale(maxAbsInt: bigint): ReportedScale {
    if (maxAbsInt >= MILLION_THRESHOLD) return { divisor: 1_000_000, unit: "millions" };

    if (maxAbsInt >= THOUSAND_THRESHOLD) return { divisor: 1_000, unit: "thousands" };

    return { divisor: 1, unit: null };
}

/** Resolve the verified display unit kind for an offering fact using explicit `unit_kind` / `unit` evidence. */
export function ipoFactUnitKind(fact: Pick<V2IpoFinancialFact, "concept" | "currency" | "unit" | "unit_kind">): ReportedUnitKind {
    return resolveReportedUnitKind({
        concept: fact.concept,
        currency: fact.currency,
        unit: fact.unit,
        unit_kind: fact.unit_kind,
    });
}

/**
 * Compute independent monetary and share-count scales across all loaded periods of one offering statement
 * using `BigInt` integer-part comparisons (never `Number(...)`).
 */
export function computeIpoStatementScales(periods: ReadonlyArray<V2IpoFinancialPeriod>): ReportedStatementScales {
    let hasMonetary = false;

    let hasPerShare = false;

    let hasShares = false;

    let hasUnknown = false;

    let maxMonetaryInt = 0n;

    let maxSharesInt = 0n;

    for (const period of periods) {
        for (const fact of period.facts) {
            const parsed = parseDecimalString(fact.value);

            if (!parsed) continue;

            const kind = ipoFactUnitKind(fact);

            const intVal = BigInt(parsed.intDigits);

            if (kind === "monetary") {
                hasMonetary = true;

                if (intVal > maxMonetaryInt) maxMonetaryInt = intVal;
            }
            else if (kind === "shares") {
                hasShares = true;

                if (intVal > maxSharesInt) maxSharesInt = intVal;
            }
            else if (kind === "per_share") {
                hasPerShare = true;
            }
            else {
                hasUnknown = true;
            }
        }
    }

    return {
        hasMonetary,
        hasPerShare,
        hasShares,
        hasUnknown,
        monetary: selectBigIntScale(maxMonetaryInt),
        shares: selectBigIntScale(maxSharesInt),
    };
}

/**
 * Format an offering decimal string for display without `Number(...)` conversion.
 * - Preserves zero (`0`, or `0.00` for per-share) and negative signs (`-`).
 * - Keeps `per_share`, `ratio`, `percent`, and `unknown` strictly unscaled.
 * - Keeps scale exceptions (`|scaled| < 0.005` for a nonzero value in a scaled table) unscaled with `(unscaled)`.
 * - When unscaled, preserves all exact digits from the filing.
 */
export function formatIpoDecimalValue(
    raw: string,
    kind: ReportedUnitKind,
    scales: ReportedStatementScales,
    unitKindRaw?: V2UnitKind,
): FormattedIpoValue {
    const exactText = formatIpoExactValue(raw);

    const parsed = parseDecimalString(raw);

    if (!parsed) return { exactText, isUnscaledFallback: false, text: raw.trim() };

    if (kind === "per_share") {
        if (parsed.isZero) return { exactText: "0.00", isUnscaledFallback: false, text: "0.00" };

        const frac = parsed.fracDigits.length >= 2 ? parsed.fracDigits : parsed.fracDigits.padEnd(2, "0");

        const sign = parsed.negative ? "-" : "";

        const text = `${sign}${addGroupingCommas(parsed.intDigits)}.${frac}`;

        return { exactText, isUnscaledFallback: false, text };
    }

    if (kind === "unknown") {
        if (parsed.isZero) {
            return {
                exactText,
                isUnscaledFallback: false,
                text: unitKindRaw === "percent" ? "0%" : "0",
            };
        }

        const text = unitKindRaw === "percent" ? `${exactText}%` : exactText;

        return { exactText, isUnscaledFallback: false, text };
    }

    if (parsed.isZero) return { exactText, isUnscaledFallback: false, text: "0" };

    const scale = kind === "monetary" ? scales.monetary : scales.shares;

    const sign = parsed.negative ? "-" : "";

    if (scale.divisor === 1) {
        return { exactText, isUnscaledFallback: false, text: exactText };
    }

    const shift = scale.divisor === 1_000_000 ? 6 : 3;

    const rounded = shiftAndRoundHalfEven(parsed, shift, 2);

    if (rounded.isZero) {
        // Nonzero value would round to 0.00 at table scale: keep unscaled with explicit scale exception.
        return {
            exactText,
            isUnscaledFallback: true,
            text: `${exactText} (unscaled)`,
        };
    }

    const frac = trimTrailingZeros(rounded.fracDigits, 0);

    const grouped = addGroupingCommas(rounded.intDigits);

    const text = frac.length > 0 ? `${sign}${grouped}.${frac}` : `${sign}${grouped}`;

    return { exactText, isUnscaledFallback: false, text };
}

/**
 * Format the table-level scale note for an offering statement, only naming a currency when every monetary period
 * agrees on a single ISO 4217 code.
 */
export function ipoScaleNote(
    scales: ReportedStatementScales,
    currencies: ReadonlyArray<string>,
): null | string {
    const parts: Array<string> = [];

    const singleCurrency = currencies.length === 1 ? currencies[0] : null;

    if (scales.hasMonetary && scales.monetary.unit) {
        parts.push(singleCurrency ? `${singleCurrency} in ${scales.monetary.unit}` : `Monetary values in ${scales.monetary.unit}`);
    }

    if (scales.hasShares && scales.shares.unit) {
        parts.push(`Shares in ${scales.shares.unit}`);
    }

    if (parts.length === 0) return null;

    const exceptions: Array<string> = [];

    if (scales.hasPerShare) exceptions.push("per-share data");

    if (scales.hasUnknown) exceptions.push("ratios / unproved units");

    const suffix = exceptions.length > 0 ? ` (except ${exceptions.join(" and ")})` : "";

    return `${parts.join(" · ")}${suffix}`;
}

/** Collect every distinct nonblank ISO 4217 currency across an offering statement's periods and monetary cells. */
export function ipoStatementCurrencies(periods: ReadonlyArray<V2IpoFinancialPeriod>): Array<string> {
    const seen = new Set<string>();

    for (const period of periods) {
        const periodCurrency = period.currency?.trim();

        if (periodCurrency) seen.add(periodCurrency.toUpperCase());

        for (const fact of period.facts) {
            const factCurrency = fact.currency?.trim();

            if (factCurrency && (fact.unit_kind === "money" || fact.unit_kind === "per_share")) {
                seen.add(factCurrency.toUpperCase());
            }
        }
    }

    return Array.from(seen).sort();
}

const OPAQUE_HTML_CONCEPT = /^html:/iu;

/**
 * Proven identity key for aligning rows within an offering (never by printed caption alone).
 * - Standardized: `metric_id` (when non-null) else `concept`
 * - As-reported: `concept` (opaque `html:*` concepts are never merged across periods unless identical non-ambiguous concept)
 * - Qualified by `unit_kind`, normalized `currency ?? unit`, and explicit classification qualifiers.
 */
function provenFactIdentity(fact: V2IpoFinancialFact, basis: V2IpoFinancialPeriod["basis"]): null | string {
    const primary = basis === "standardized"
        ? (fact.metric_id?.trim() || fact.concept.trim())
        : fact.concept.trim();

    if (!primary) return null;

    // Opaque html:* concepts without a proven metric_id in as-reported are never collapsed across unrelated captions
    // unless their exact concept token matches unambiguously within the offering.
    const unitScope = fact.currency?.trim().toUpperCase() || fact.unit.trim();

    return JSON.stringify([
        basis,
        primary,
        fact.unit_kind,
        unitScope,
        fact.parent_attribution ?? null,
        fact.share_class ?? null,
        fact.cash_boundary ?? null,
    ]);
}

/**
 * A row is marked as a total ONLY when explicitly proved (e.g. a proved additive/subtotal formula with complete proof),
 * never inferred from caption text like "Total revenue".
 */
function isProvedTotal(fact: V2IpoFinancialFact): boolean {
    if (!fact.formula || fact.proof_status !== "complete") return false;

    const method = fact.formula.method;

    return method === "subtotal" || method === "total" || method === "statement_subtotal";
}

/**
 * Align offering statement facts across periods by proven identity (never by caption alone).
 * Ambiguous duplicates within any period or opaque unkeyed lines stay separate and are never summed.
 */
export function buildIpoStatementRows(periods: ReadonlyArray<V2IpoFinancialPeriod>): Array<IpoStatementRow> {
    const ambiguous = new Set<string>();

    for (const period of periods) {
        const seen = new Set<string>();

        for (const fact of period.facts) {
            const id = provenFactIdentity(fact, period.basis);

            if (!id) continue;

            if (seen.has(id)) ambiguous.add(id);

            seen.add(id);
        }
    }

    const rows = new Map<string, IpoStatementRow>();

    for (const [column, period] of periods.entries()) {
        for (const [index, fact] of period.facts.entries()) {
            const identity = provenFactIdentity(fact, period.basis);

            // In as-reported mode, never collapse an opaque `html:*` line with a different-caption line or duplicate.
            const key = !identity || ambiguous.has(identity)
                ? JSON.stringify([identity ?? "unkeyed", column, index])
                : OPAQUE_HTML_CONCEPT.test(fact.concept) && period.basis === "as_reported"
                    ? JSON.stringify([identity, fact.label ?? ""])
                    : identity;

            const caption = fact.label?.trim() || fact.concept;

            const existing = rows.get(key);

            if (!existing) {
                rows.set(key, {
                    concept: fact.concept,
                    currency: fact.currency,
                    factByPeriod: new Map([[column, fact]]),
                    isTotal: isProvedTotal(fact),
                    key,
                    label: caption,
                    metricId: fact.metric_id,
                    previousLabels: [],
                    unit: fact.unit,
                    unitKind: ipoFactUnitKind(fact),
                });
            }
            else {
                existing.factByPeriod.set(column, fact);

                if (isProvedTotal(fact)) existing.isTotal = true;

                if (caption !== existing.label && !existing.previousLabels.includes(caption)) {
                    existing.previousLabels.push(caption);
                }
            }
        }
    }

    return Array.from(rows.values());
}

/** Stable React key for one offering statement period column. */
export function ipoPeriodKey(period: V2IpoFinancialPeriod): string {
    return JSON.stringify([
        period.basis,
        period.source.accession,
        period.statement,
        period.period_kind,
        period.period_end,
        period.period_start,
        period.period_kind === "duration" && period.period_start === null ? period.duration_months : null,
        period.balance_basis ?? null,
        period.is_synthetic_period ?? false,
        period.derived_period_kind ?? null,
    ]);
}

const DERIVED_KIND_LABELS: Record<NonNullable<V2IpoFinancialPeriod["derived_period_kind"]>, string> = {
    quarter: "Derived quarter",
    ttm: "Derived TTM",
    ytd: "Derived YTD",
};

/**
 * Period header badges/labels preserving inception windows, derived periods, balance basis, and unstated starts.
 */
export function ipoPeriodMetaLabels(period: V2IpoFinancialPeriod): {
    derivedBadge: null | string;
    isInception: boolean;
} {
    const derivedBadge = period.is_synthetic_period && period.derived_period_kind
        ? DERIVED_KIND_LABELS[period.derived_period_kind]
        : period.is_synthetic_period
            ? "Derived period"
            : null;

    const isInception = period.facts.some(fact => fact.period_basis === "inception");

    return { derivedBadge, isInception };
}

/** Native date override text when a single fact's window differs from the enclosing statement period. */
export function ipoNativeWindow(fact: Pick<V2IpoFinancialFact, "native_end" | "native_start">): null | string {
    if (fact.native_end === null) return null;

    return fact.native_start === null ? `As of ${formatDay(fact.native_end)}` : `${formatDay(fact.native_start)} – ${formatDay(fact.native_end)}`;
}

/** Collect distinct filings observed across loaded periods, newest `filed_at` first, for original/amendment switching. */
export function ipoFilingOptions(periods: ReadonlyArray<V2IpoFinancialPeriod>): Array<IpoFilingOption> {
    const byAccession = new Map<string, IpoFilingOption>();

    for (const period of periods) {
        const { accession, filed_at: filedAt, form, kind } = period.source;

        if (!byAccession.has(accession)) {
            byAccession.set(accession, { accession, filedAt, form, kind });
        }
    }

    return Array.from(byAccession.values()).sort((a, b) => b.filedAt.localeCompare(a.filedAt));
}
