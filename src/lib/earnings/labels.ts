import type { HitMatch, MatchSpan, SearchMode, V2GuidanceItem, V2TranscriptVersion } from "@/lib/api/types";

import { formatMoneyCompact } from "@/lib/format";
import { formatNumberEnCompact } from "@/lib/utils";

type Direction = V2GuidanceItem["direction"];

/** Labels of the API's normalized guidance / KPI vocabulary (`metric_normalized`). */
const METRIC_LABELS: Record<string, string> = {
    capex: "Capex",
    ebitda: "EBITDA",
    eps_gaap: "EPS (GAAP)",
    eps_non_gaap: "EPS (non-GAAP)",
    fcf: "Free cash flow",
    gross_margin: "Gross margin",
    net_income: "Net income",
    operating_income: "Operating income",
    operating_margin: "Operating margin",
    opex: "Opex",
    other: "Other",
    revenue: "Revenue",
    share_count: "Share count",
    tax_rate: "Tax rate",
};

const SEGMENT_PREFIX = "segment:";

/** "snake_case" / "kebab-case" → "Snake case". */
function sentenceCase(value: string) {
    const words = value.replaceAll("_", " ").replaceAll("-", " ").trim();

    return words.length === 0 ? words : words[0].toUpperCase() + words.slice(1);
}

/** Where a call's start time came from (`call_time_source`, as the contract's description lists them). */
const CALL_TIME_SOURCE_LABELS: Record<string, string> = {
    edgar: "SEC filing",
    estimate: "Estimate",
    human: "Set by a person",
    ir_feed: "Company IR feed",
    provisional: "Provisional",
    vendor: "Data vendor",
    wire: "Newswire",
};

/** Where a press release was found (`PressRelease.origin`). */
const PRESS_RELEASE_ORIGIN_LABELS: Record<string, string> = {
    edgar: "8-K exhibit",
    ir_page: "Company IR site",
    wire: "Newswire",
};

/** "Company IR feed" for `ir_feed`; an unknown source is sentence-cased. */
export const callTimeSourceLabel = (source: string) => CALL_TIME_SOURCE_LABELS[source] ?? sentenceCase(source);

/** "8-K exhibit" for `edgar`; an unknown origin is sentence-cased. */
export const pressReleaseOriginLabel = (origin: string) => PRESS_RELEASE_ORIGIN_LABELS[origin] ?? sentenceCase(origin);

/** A free-text origin code (the deck's `origin`, "q4_reports") in words: "Q4 reports". */
export const originCodeLabel = (origin: string) => sentenceCase(origin);

/** "Revenue", "EPS (non-GAAP)", "Segment: qtl" for `segment:<slug>`; unknown values sentence-cased. */
export function metricLabel(normalized: null | string) {
    if (!normalized) return "—";

    if (normalized.startsWith(SEGMENT_PREFIX)) {
        return `Segment: ${normalized.slice(SEGMENT_PREFIX.length).replaceAll("-", " ")}`;
    }

    // Any other `<metric>:<slug>` ("segment_growth:edge_computing"): the metric in words, then the slug.
    const colon = normalized.indexOf(":");

    if (colon > 0) {
        const head = normalized.slice(0, colon);

        return `${METRIC_LABELS[head] ?? sentenceCase(head)}: ${normalized.slice(colon + 1).replaceAll(/[-_]/g, " ")}`;
    }

    return METRIC_LABELS[normalized] ?? sentenceCase(normalized);
}

/** Display names of the Guidance catalog (`x-guidance-metrics`; proved equal by `guidance-contract.test.ts`). KPI labels stay with `metricLabel`. */
export const GUIDANCE_METRIC_LABELS: Record<string, string> = {
    capex: "Capital expenditures",
    capex_growth: "Capital expenditure growth",
    capex_pct_revenue: "Capital expenditures as a percentage of revenue",
    dividend_per_share: "Dividend per share",
    ebitda: "EBITDA",
    ebitda_growth: "EBITDA growth",
    ebitda_margin: "EBITDA margin",
    eps_gaap: "GAAP earnings per share",
    eps_gaap_growth: "GAAP earnings per share growth",
    eps_non_gaap: "Non-GAAP earnings per share",
    eps_non_gaap_growth: "Non-GAAP earnings per share growth",
    fcf: "Free cash flow",
    fcf_conversion: "Free cash flow conversion",
    fcf_growth: "Free cash flow growth",
    fcf_margin: "Free cash flow margin",
    gross_margin: "Gross margin",
    net_income: "Net income",
    net_income_growth: "Net income growth",
    operating_income: "Operating income",
    operating_income_growth: "Operating income growth",
    operating_margin: "Operating margin",
    opex: "Operating expenses",
    opex_growth: "Operating expense growth",
    opex_pct_revenue: "Operating expenses as a percentage of revenue",
    other_income_expense_net: "Other income and expense, net",
    revenue: "Revenue",
    revenue_growth: "Revenue growth",
    share_count: "Share count",
    tax_rate: "Tax rate",
};

const UNRESOLVED_METRIC = /^other:unresolved:[a-f0-9]{32}$/;

const CUSTOM_METRIC = /^other:([a-z0-9]+(?:-[a-z0-9]+)*)(?:--[a-f0-9]{24})?$/;

/** Words of a catalog slug, never its collision hash: "ipad-mac" → "Ipad mac". */
const slugWords = (slug: string) => sentenceCase(slug.replaceAll("-", " "));

/** An internal key, not a name: a catalog key, `<family>:<slug>`, or the retired generic `other`. */
const isInternalMetricKey = (text: string) =>
    text.toLowerCase() === "other" || text in GUIDANCE_METRIC_LABELS || /^[a-z0-9_]+:[a-z0-9:_-]+$/.test(text);

/** The canonical key's name: known keys by catalog label, "Services growth" for `segment_growth:services`, a custom key by its slug. */
export function guidanceCanonicalLabel(normalized: null | string): null | string {
    if (!normalized) return null;

    if (normalized in GUIDANCE_METRIC_LABELS) return GUIDANCE_METRIC_LABELS[normalized];

    if (UNRESOLVED_METRIC.test(normalized)) return null;

    const [family, ...rest] = normalized.split(":");

    const slug = rest.join(":");

    if (family === "segment_growth" && slug) return `${slugWords(slug)} growth`;

    if (family === "segment" && slug) return `Segment: ${slug.replaceAll("-", " ")}`;

    const custom = CUSTOM_METRIC.exec(normalized);

    return custom ? slugWords(custom[1]) : null;
}

/**
 * The Guidance row's name: the metric as stated first, else the canonical name. A stated text that is only an internal
 * key (`other`, `dividend_per_share`, `other:x`) yields the canonical name; no bare slug or generic "Other" shows.
 */
export function guidanceMetricLabel(item: Pick<V2GuidanceItem, "metric" | "metric_normalized">): string {
    const stated = item.metric?.trim();

    const canonical = guidanceCanonicalLabel(item.metric_normalized);

    if (stated && !isInternalMetricKey(stated)) return stated;

    return canonical ?? "Unnamed metric";
}

/** The canonical name beside a stated one that does not already say it ("OINE" → "Other income and expense, net"). */
export function guidanceCanonicalNote(item: Pick<V2GuidanceItem, "metric" | "metric_normalized">): null | string {
    const stated = item.metric?.trim();

    const canonical = guidanceCanonicalLabel(item.metric_normalized);

    if (!stated || !canonical || isInternalMetricKey(stated)) return null;

    return stated.toLowerCase().includes(canonical.toLowerCase()) || canonical.toLowerCase().includes(stated.toLowerCase()) ? null : canonical;
}

/** A history exists for a canonical key only; an event-local unresolved identity gains no cross-event history. */
export const guidanceHistoryMetric = (item: Pick<V2GuidanceItem, "metric_normalized">): null | string =>
    item.metric_normalized && !UNRESOLVED_METRIC.test(item.metric_normalized) && item.metric_normalized !== "other"
        ? item.metric_normalized
        : null;

/** What a statement is. A declaration is not a payment; null = not resolved (never assumed outlook or intention). */
export const STATEMENT_KIND_LABELS: Record<NonNullable<V2GuidanceItem["statement_kind"]>, string> = {
    capital_allocation_intent: "Capital allocation intention",
    dividend_declared: "Declared dividend",
    outlook: "Outlook",
    repurchase_authorized: "Authorized repurchase",
};

export const STATEMENT_KIND_HINTS: Record<NonNullable<V2GuidanceItem["statement_kind"]>, string> = {
    capital_allocation_intent: "An intention stated by the company, not a declaration or a commitment.",
    dividend_declared: "A declared dividend, not a payment.",
    outlook: "A forecast.",
    repurchase_authorized: "An authorized buyback, not its execution.",
};

export const UNCLASSIFIED_KIND_LABEL = "Unclassified";

export const statementKindLabel = (kind: V2GuidanceItem["statement_kind"]) =>
    kind ? STATEMENT_KIND_LABELS[kind] : UNCLASSIFIED_KIND_LABEL;

/** Units a KPI's stated value shows by a symbol ("$8.2 billion", "42%"), and the unit's words when it does not. */
const UNIT_SYMBOLS: Partial<Record<string, { symbol: string; words: string }>> = { pct: { symbol: "%", words: "%" }, usd: { symbol: "$", words: "USD" } };

/**
 * The unit shown after a KPI's stated value: none when the text already carries it ("$8.2 billion" + `usd`,
 * "42%" + `pct`), else the unit in words ("shares").
 */
export function kpiUnitSuffix(valueText: string, unit: null | string): null | string {
    if (!unit) return null;

    const known = UNIT_SYMBOLS[unit];

    if (!known) return unit.replaceAll("_", " ");

    return valueText.includes(known.symbol) ? null : known.words;
}

/** A numeric comparison needs at least one pair of comparable values from the API. */
export function guidanceComparison(item: Pick<V2GuidanceItem, "change_vs_prior" | "direction">): Direction {
    if (item.direction === "withdrawn") return "withdrawn";

    const change = item.change_vs_prior;

    if (!change || Object.values(change).every(delta => delta === null)) return "unknown";

    return item.direction;
}

export const DIRECTION_STYLES: Record<Direction, { className: string; label: string }> = {
    lowered: { className: "bg-muted text-muted-foreground", label: "Lowered" },
    maintained: { className: "bg-muted text-muted-foreground", label: "Maintained" },
    new: { className: "border-border text-muted-foreground", label: "No comparison" },
    raised: { className: "bg-muted text-muted-foreground", label: "Raised" },
    unknown: { className: "border-border text-muted-foreground", label: "No comparison" },
    withdrawn: { className: "bg-amber-500/15 text-amber-700 dark:text-amber-400", label: "Withdrawn" },
};

export const PERIOD_KIND_LABELS: Record<V2GuidanceItem["period_kind"], string> = {
    fiscal_year: "Fiscal year",
    half: "Half year",
    other: "Other",
    quarter: "Quarter",
};

export const BASIS_LABELS: Record<V2GuidanceItem["basis"], string> = {
    gaap: "GAAP",
    non_gaap: "Non-GAAP",
    unknown: "—",
};

export const TONE_SHIFT_LABELS: Record<"more_cautious" | "more_positive" | "unchanged", string> = {
    more_cautious: "More cautious",
    more_positive: "More positive",
    unchanged: "Unchanged",
};

/** The four participant groups of the Participants tab, in display order. */
export const ROLE_GROUPS = ["management", "analyst", "operator", "unknown"] as const;

export type RoleGroup = (typeof ROLE_GROUPS)[number];

export const ROLE_GROUP_LABELS: Record<RoleGroup, string> = {
    analyst: "Analysts",
    management: "Management",
    operator: "Operator",
    unknown: "Unknown",
};

/** The pipeline's roles (`executive`, `ir_host`, `analyst`, `operator`, `unknown`) → a group. */
export function roleGroup(role: null | string): RoleGroup {
    switch (role) {
        case "analyst":
            return "analyst";
        case "executive":
        case "ir_host":
        case "management":
            return "management";
        case "operator":
            return "operator";
        default:
            return "unknown";
    }
}

const PARTICIPATION_KIND_LABELS: Record<string, string> = {
    ceo_absent: "CEO absent",
    ceo_no_questions: "CEO answered no questions",
    cfo_absent: "CFO absent",
    first_appearance: "First appearance",
    new_ceo: "New CEO",
    new_cfo: "New CFO",
    new_ir_host: "New IR host",
};

/** "New CFO", "First appearance"; unknown kinds sentence-cased. */
export function participationKindLabel(kind: string) {
    return PARTICIPATION_KIND_LABELS[kind] ?? sentenceCase(kind);
}

/**
 * The readable part of a participation event's `detail` (title, role, how many people);
 * ids (`priorEventUid`, `personIds`, …) are left out.
 */
export function participationDetailText(detail: null | Record<string, unknown>) {
    if (!detail) return "";

    const parts: Array<string> = [];

    if (typeof detail.title === "string" && detail.title.length > 0) parts.push(detail.title);

    if (typeof detail.role === "string" && detail.role.length > 0) parts.push(sentenceCase(detail.role));

    if (Array.isArray(detail.personIds) && detail.personIds.length > 1) {
        parts.push(`${detail.personIds.length} people`);
    }

    return parts.join(" · ");
}

/** A 0–1 share as "42.5%"; null / non-finite → "—". */
export function percent(share: null | number | undefined, digits = 1) {
    if (share === null || share === undefined || !Number.isFinite(share)) return "—";

    return `${(share * 100).toFixed(digits)}%`;
}

/** A number with up to `digits` decimals ("1,234.5"); null → "—". */
export function formatDecimal(value: null | number | undefined, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";

    return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

/** A signed change ("+0.12", "−0.05", "0"); null → null (the caller shows "not available"). */
export function formatSigned(value: null | number | undefined, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(value)) return null;

    const abs = formatDecimal(Math.abs(value), digits);

    if (value > 0) return `+${abs}`;

    return value < 0 ? `−${abs}` : abs;
}

/**
 * One guidance figure in its unit: `usd` → "$9.70 B" (currency code when not USD), `pct` →
 * "45%", `shares` → "1.20 B shares", anything else plain. Null → "—".
 */
export function formatGuidanceValue(
    value: null | number,
    unit: null | string,
    currency: null | string,
    fractionDigits = 2,
) {
    if (value === null || !Number.isFinite(value)) return "—";

    const compact = Math.abs(value) >= 1000 ? formatNumberEnCompact(value) : formatDecimal(value, fractionDigits);

    switch (unit) {
        case "pct":
            return `${formatDecimal(value, fractionDigits)}%`;
        case "shares":
            return `${compact} shares`;
        case "usd":
            // The money format of every other cell: "$9.7B", "$2.05", "€1.2B".
            return formatMoneyCompact(value, currency ?? "USD", fractionDigits);
        default:
            return currency ? `${currency} ${compact}` : compact;
    }
}

/** "low – high", a single bound, or the point value when neither bound is set. */
export function formatGuidanceRange(item: Pick<V2GuidanceItem, "currency" | "high" | "low" | "midpoint" | "unit">) {
    const { currency, high, low, midpoint, unit } = item;

    if (low === null && high === null) return formatGuidanceValue(midpoint, unit, currency, 4);

    if (low === null || high === null || low === high) {
        return formatGuidanceValue(low ?? high, unit, currency);
    }

    return `${formatGuidanceValue(low, unit, currency)} – ${formatGuidanceValue(high, unit, currency)}`;
}

export type HighlightPart = { match: boolean; text: string };

/**
 * Splits `text` into parts with the query's terms marked (case-insensitive). Plain string
 * comparison — the query is never turned into a regular expression. Terms shorter than two
 * characters are ignored; at each position the longest matching term wins.
 */
export function highlightTerms(text: string, query: string): Array<HighlightPart> {
    const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(term => term.length >= 2))]
        .sort((a, b) => b.length - a.length);

    if (terms.length === 0 || text.length === 0) return text.length === 0 ? [] : [{ match: false, text }];

    const lower = text.toLowerCase();

    // A few characters change length when lower-cased ("İ"): positions would drift.
    if (lower.length !== text.length) return [{ match: false, text }];

    const parts: Array<HighlightPart> = [];

    let plainStart = 0;

    let index = 0;

    while (index < text.length) {
        const term = terms.find(candidate => lower.startsWith(candidate, index));

        if (!term) {
            index += 1;

            continue;
        }

        if (index > plainStart) parts.push({ match: false, text: text.slice(plainStart, index) });

        parts.push({ match: true, text: text.slice(index, index + term.length) });

        index += term.length;

        plainStart = index;
    }

    if (plainStart < text.length) parts.push({ match: false, text: text.slice(plainStart) });

    return parts;
}

/**
 * Splits `text` into parts with the server's match spans (`hit.match.spans`) marked. Spans are code-point offsets — an
 * emoji is one position, two UTF-16 units — so the text is indexed through `Array.from`. Out-of-range spans are
 * clamped, overlapping or touching ones merged.
 */
export function highlightSpans(text: string, spans: ReadonlyArray<MatchSpan>): Array<HighlightPart> {
    const points = Array.from(text);

    if (points.length === 0) return [];

    const ordered = spans
        .map(span => ({ end: Math.min(span.end, points.length), start: Math.max(span.start, 0) }))
        .filter(span => span.start < span.end)
        .sort((a, b) => a.start - b.start);

    const parts: Array<HighlightPart> = [];

    let cursor = 0;

    for (const span of ordered) {
        if (span.end <= cursor) continue;

        const start = Math.max(span.start, cursor);

        const marked = points.slice(start, span.end).join("");

        if (start > cursor) parts.push({ match: false, text: points.slice(cursor, start).join("") });

        const last = parts.at(-1);

        if (last?.match) last.text += marked;
        else parts.push({ match: true, text: marked });

        cursor = span.end;
    }

    if (cursor < points.length) parts.push({ match: false, text: points.slice(cursor).join("") });

    return parts;
}

/** The mode chips' labels; exhaustive over the API's mode enum (the server functions' zod enum is its keys). */
export const SEARCH_MODE_LABELS: Record<SearchMode, string> = {
    lexical: "Keyword",
    literal: "Exact",
};

/** `true` only when `Listed` names every member of `All` (a list typed against a generated union). */
export type ListsEvery<TAll, TListed> = [Exclude<TAll, TListed>] extends [never] ? true : never;

/** Every search mode in chip order (Keyword first, the API default). */
export const SEARCH_MODES = ["lexical", "literal"] as const satisfies ReadonlyArray<SearchMode>;

// Compile-time: a mode the API adds fails here until it is listed above (and labelled in SEARCH_MODE_LABELS).
export const SEARCH_MODES_COMPLETE: ListsEvery<SearchMode, (typeof SEARCH_MODES)[number]> = true;

/** A hit's match badge: how it matched (keyword or exact). */
export const MATCH_TYPE_LABELS: Record<HitMatch["type"], string> = {
    lexical: "keyword",
    literal: "exact",
};

// O7 group 5 (backend tasks/data-api-dashboard 1-overhaul task 7): call header and transcript version facts.

/** Reader-facing version kind; correction authors and internal stages are not public. */
export function versionKindText(version: Pick<V2TranscriptVersion, "version_kind">): string {
    return sentenceCase(version.version_kind);
}

/**
 * Below this `speaker_confidence` a named turn is marked "speaker uncertain". The pipeline only accepts a name from
 * 0.6 (`MIN_ASSIGNMENT_CONFIDENCE`), so the band 0.6–0.8 is the accepted-but-weak attribution.
 */
export const LOW_SPEAKER_CONFIDENCE = 0.8;

/** A named turn whose attribution is weak (`speaker_confidence` below `LOW_SPEAKER_CONFIDENCE`; null = not stated). */
export const isLowSpeakerConfidence = (name: null | string, confidence: null | number | undefined) =>
    name !== null && confidence !== null && confidence !== undefined && confidence < LOW_SPEAKER_CONFIDENCE;
