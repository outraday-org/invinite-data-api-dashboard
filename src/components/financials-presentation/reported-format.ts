import type { V2StatementPeriod, V2StatementsResponse, V2UnitKind } from "@/lib/api/types";

import { isPerShare, isPerShareUnit } from "@/lib/financials/flow/per-share";
import { isShareCountConcept } from "@/lib/financials/flow/root-eligibility";
import { formatNumberEnCompact, formatPercentCompact } from "@/lib/utils";

import type { TreeRow } from "./types";

export type ReportedUnitKind = "monetary" | "per_share" | "shares" | "unknown";

export type UnitEvidence = {
    concept?: null | string;
    currency?: null | string;
    unit?: null | string;
    unit_kind?: null | V2UnitKind;
};

export type ReportedScale = {
    divisor: 1 | 1_000 | 1_000_000;
    unit: "millions" | "thousands" | null;
};

export type ReportedStatementScales = {
    hasMonetary: boolean;
    hasPerShare: boolean;
    hasShares: boolean;
    hasUnknown: boolean;
    monetary: ReportedScale;
    shares: ReportedScale;
};

export type FormattedReportedValue = {
    isUnscaledFallback: boolean;
    text: string;
};

const MILLION = 1_000_000;

const THOUSAND = 1_000;

const MILLION_THRESHOLD = 100_000_000;

const THOUSAND_THRESHOLD = 100_000;

/** Standard XBRL taxonomies whose concept names carry reliable unit conventions. */
const RECOGNIZED_TAXONOMY_PREFIXES = new Set(["dei", "ifrs-full", "us-gaap"]);

/**
 * Additional recognized US-GAAP / IFRS share-count concepts beyond the four backend catalog metrics in
 * `SHARE_COUNT_CONCEPTS` (keeping Flow root eligibility untouched).
 */
const EXTRA_SHARE_COUNT_CONCEPTS = new Set([
    "AdjustedWeightedAverageShares",
    "CommonStockSharesAuthorized",
    "CommonStockSharesSubscribedButUnissued",
    "NumberOfSharesIssued",
    "NumberOfSharesOutstanding",
    "PreferredStockSharesAuthorized",
    "PreferredStockSharesIssued",
    "PreferredStockSharesOutstanding",
    "TreasuryStockCommonShares",
    "TreasuryStockShares",
    "TreasuryStockSharesAcquired",
    "WeightedAverageNumberOfSharesIssuedBasic",
    "WeightedAverageNumberOfSharesOutstandingDiluted",
    "WeightedAverageShares",
]);

const SHARE_COUNT_PATTERN = /^(?:WeightedAverageNumberOf.*Shares.*|Stock(?:Issued|Repurchased)DuringPeriodShares.*|(?:Common|Preferred|Treasury)Stock.*Shares(?:Outstanding|Issued|Authorized|Acquired|Retired)?)$/u;

/** Non-monetary ratio, rate, percentage, margin, count, term, or unit-price concepts that must stay unscaled. */
const NON_MONETARY_CONCEPT_PATTERN = /(?:Rate|Ratio|Percent|Percentage|Margin|Multiple|Factor|NumberOf|Count|Term|Days|Years|Months|PerUnit|Price|Yield|Index|Turnover|Beta|Volatility)(?:[A-Z0-9]|$)/u;

/** Exact canonical monetary concepts across income statement, balance sheet, and cash flow (US-GAAP / IFRS). */
const MONETARY_CONCEPTS = new Set([
    "AccountsPayableCurrent",
    "AccountsReceivableNetCurrent",
    "AccruedLiabilitiesCurrent",
    "AccumulatedOtherComprehensiveIncomeLossNetOfTax",
    "Assets",
    "AssetsCurrent",
    "AssetsNoncurrent",
    "Cash",
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsAndShortTermInvestments",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect",
    "CommercialPaper",
    "CommonStocksIncludingAdditionalPaidInCapital",
    "ComprehensiveIncomeNetOfTax",
    "ContractWithCustomerLiabilityCurrent",
    "CostOfGoodsAndServicesSold",
    "CostOfGoodsSold",
    "CostOfRevenue",
    "CostOfSales",
    "DeferredIncomeTaxExpenseBenefit",
    "DepreciationDepletionAndAmortization",
    "EffectOfExchangeRateOnCashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "Goodwill",
    "GrossProfit",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    "IncomeTaxExpenseBenefit",
    "IntangibleAssetsNetExcludingGoodwill",
    "InterestExpense",
    "InterestIncome",
    "InterestIncomeExpenseNet",
    "InventoryNet",
    "Liabilities",
    "LiabilitiesAndStockholdersEquity",
    "LiabilitiesCurrent",
    "LiabilitiesNoncurrent",
    "LongTermDebtCurrent",
    "LongTermDebtNoncurrent",
    "MarketableSecuritiesCurrent",
    "MarketableSecuritiesNoncurrent",
    "NetCashProvidedByUsedInFinancingActivities",
    "NetCashProvidedByUsedInInvestingActivities",
    "NetCashProvidedByUsedInOperatingActivities",
    "NetIncomeLoss",
    "NonoperatingIncomeExpense",
    "NontradeReceivablesCurrent",
    "OperatingExpenses",
    "OperatingIncomeLoss",
    "OtherAssetsCurrent",
    "OtherAssetsNoncurrent",
    "OtherLiabilitiesCurrent",
    "OtherLiabilitiesNoncurrent",
    "OtherNonoperatingIncomeExpense",
    "PaymentsForRepurchaseOfCommonStock",
    "PaymentsOfDividends",
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "ProceedsFromIssuanceOfLongTermDebt",
    "ProductRevenue",
    "ProfitLoss",
    "PropertyPlantAndEquipmentNet",
    "RepaymentsOfLongTermDebt",
    "ResearchAndDevelopmentExpense",
    "RestructuringCharges",
    "RetainedEarningsAccumulatedDeficit",
    "Revenue",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "SellingGeneralAndAdministrativeExpense",
    "ServiceRevenue",
    "ShareBasedCompensation",
    "ShortTermInvestments",
    "StockholdersEquity",
    "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
]);

/**
 * Disciplined monetary taxonomy stems (applied only after namespace validation, per-share, share-count, and
 * non-monetary guards).
 */
const MONETARY_CONCEPT_PATTERN = new RegExp(
    [
        // Income statement: revenue, cost, profit, expenses, income, tax
        "(?:Revenue|Revenues|Sales|CostOfRevenue|CostOfSales|CostOfGoods|GrossProfit|Profit|ProfitLoss|OperatingIncome|IncomeLoss|NetIncome|Earnings|Expense|Expenses|ExpenseBenefit|Costs|Charges|Depreciation|Amortization|Depletion|Impairment|Provision|Compensation|GainLoss|GainsLosses|IncomeTax|TaxExpense|TaxBenefit)",
        // Balance sheet: assets, liabilities, equity
        "(?:Cash|MarketableSecurities|ShortTermInvestments|LongTermInvestments|Receivable|Receivables|Inventory|Inventories|Prepaid|Assets|PropertyPlantAndEquipment|Goodwill|IntangibleAssets|RightOfUseAsset|Payable|Payables|AccruedLiabilities|DeferredRevenue|ContractWithCustomerLiability|CommercialPaper|Debt|Borrowings|LeaseLiability|Liabilities|RetainedEarnings|AdditionalPaidInCapital|AccumulatedOtherComprehensiveIncome|StockholdersEquity|ShareholdersEquity|NoncontrollingInterest|CommonStockValue|PreferredStockValue|TreasuryStockValue|Equity)",
        // Cash flow: operating/investing/financing flows, payments, proceeds, repayments, FX on cash
        "(?:^NetCashProvidedByUsedIn|^CashProvidedByUsedIn|^CashFlowsFrom|^PaymentsTo|^PaymentsFor|^PaymentsOf|^ProceedsFrom|^RepaymentsOf|^EffectOfExchangeRateOnCash|^DividendsPaid|^CapitalExpenditures|^IncreaseDecreaseIn)",
    ].join("|"),
    "u",
);

/**
 * Validates that a concept is either a bare taxonomy local name (no custom prefix) or uses a recognized standard
 * taxonomy prefix (`us-gaap`, `ifrs-full`, `dei`). Custom namespaces (e.g. `acme:EarningsPerShareBasic`) return null.
 */
export function parseRecognizedConcept(concept: null | string | undefined): null | string {
    const trimmed = concept?.trim();

    if (!trimmed) return null;

    const colonIndex = trimmed.indexOf(":");

    if (colonIndex >= 0) {
        const prefix = trimmed.slice(0, colonIndex).toLowerCase();

        const local = trimmed.slice(colonIndex + 1);

        if (!local || local.includes(":") || !RECOGNIZED_TAXONOMY_PREFIXES.has(prefix)) return null;

        return local;
    }

    const underscoreIndex = trimmed.indexOf("_");

    if (underscoreIndex >= 0) {
        const prefix = trimmed.slice(0, underscoreIndex).toLowerCase();

        const local = trimmed.slice(underscoreIndex + 1);

        if (!local || !RECOGNIZED_TAXONOMY_PREFIXES.has(prefix)) return null;

        return local;
    }

    // Bare taxonomy local name (PascalCase XBRL element name served without namespace prefix).
    return /^[A-Z][A-Za-z0-9]*$/u.test(trimmed) ? trimmed : null;
}

/**
 * Classifies an As-Reported presentation node purely from its original `node.concept`.
 * Never inspects printed captions, numeric magnitude, key suffixes (`#group`, dimensions), `html:*`,
 * bare "Basic"/"Diluted", issuer prefixes, or period currency.
 */
export function classifyReportedConcept(concept: null | string | undefined): ReportedUnitKind {
    const local = parseRecognizedConcept(concept);

    if (!local) return "unknown";

    if (isPerShare(local)) return "per_share";

    if (isShareCountConcept(local) || EXTRA_SHARE_COUNT_CONCEPTS.has(local) || (SHARE_COUNT_PATTERN.test(local) && !local.endsWith("Value"))) {
        return "shares";
    }

    if (MONETARY_CONCEPTS.has(local)) return "monetary";

    if (NON_MONETARY_CONCEPT_PATTERN.test(local)) return "unknown";

    if (MONETARY_CONCEPT_PATTERN.test(local)) return "monetary";

    return "unknown";
}

const SHARES_UNIT_PATTERN = /^(?:xbrli[:_])?shares$/iu;

const ISO_CURRENCY_UNIT_PATTERN = /^(?:iso4217[:_])?[a-z]{3}$/iu;

/**
 * Classifies a numeric value using explicit per-value evidence (`unit_kind`, then `unit`) before falling back to
 * recognized standard taxonomy concept names. Explicit `unit_kind: "unknown"` / `"ratio"` / `"percent"` or opaque
 * per-value units stay `"unknown"` (unscaled) and are never overridden by concept heuristics or period currency.
 */
export function resolveReportedUnitKind(evidence: null | undefined | UnitEvidence): ReportedUnitKind {
    if (!evidence) return "unknown";

    if (evidence.unit_kind !== undefined && evidence.unit_kind !== null) {
        switch (evidence.unit_kind) {
            case "money": return "monetary";
            case "per_share": return "per_share";
            case "shares": return "shares";
            default: return "unknown";
        }
    }

    const rawUnit = evidence.unit?.trim();

    if (rawUnit) {
        if (isPerShareUnit(rawUnit)) return "per_share";

        if (SHARES_UNIT_PATTERN.test(rawUnit)) return "shares";

        if (ISO_CURRENCY_UNIT_PATTERN.test(rawUnit)) return "monetary";

        return "unknown";
    }

    return classifyReportedConcept(evidence.concept);
}

function selectScale(maxAbs: number): ReportedScale {
    if (maxAbs >= MILLION_THRESHOLD) return { divisor: MILLION, unit: "millions" };

    if (maxAbs >= THOUSAND_THRESHOLD) return { divisor: THOUSAND, unit: "thousands" };

    return { divisor: 1, unit: null };
}

/**
 * Computes independent monetary and share-count scales from the complete loaded statement rows (never only expanded
 * rows), so collapse/expand never rescales the table.
 */
export function computeReportedScales(rows: ReadonlyArray<TreeRow>): ReportedStatementScales {
    let hasMonetary = false;

    let hasPerShare = false;

    let hasShares = false;

    let hasUnknown = false;

    let maxMonetaryAbs = 0;

    let maxSharesAbs = 0;

    for (const row of rows) {
        if (!row.nodes) continue;

        for (const node of row.nodes.values()) {
            if (typeof node.value !== "number" || !Number.isFinite(node.value)) continue;

            const kind = resolveReportedUnitKind(node);

            const abs = Math.abs(node.value);

            if (kind === "monetary") {
                hasMonetary = true;

                if (abs > maxMonetaryAbs) maxMonetaryAbs = abs;
            }
            else if (kind === "shares") {
                hasShares = true;

                if (abs > maxSharesAbs) maxSharesAbs = abs;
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
        monetary: selectScale(maxMonetaryAbs),
        shares: selectScale(maxSharesAbs),
    };
}

function formatGrouped(absValue: number, minFractionDigits: number, maxFractionDigits: number): string {
    return new Intl.NumberFormat("en", {
        maximumFractionDigits: maxFractionDigits,
        minimumFractionDigits: minFractionDigits,
    }).format(absValue);
}

function firstSignificantFractionDigits(absValue: number, minDigits: number): number {
    if (absValue <= 0) return minDigits;

    const digits = Math.max(minDigits, Math.ceil(-Math.log10(absValue)));

    return Math.min(digits, 12);
}

function formatUnscaledPrecision(absValue: number, maxStandardDigits: number): string {
    const factor = 10 ** maxStandardDigits;

    if (Math.round(absValue * factor) > 0) {
        return formatGrouped(absValue, 0, maxStandardDigits);
    }

    const digits = firstSignificantFractionDigits(absValue, maxStandardDigits);

    return formatGrouped(absValue, 0, digits);
}

/**
 * Formats a single numeric As-Reported presentation cell according to its classified unit kind and statement scales.
 */
export function formatReportedValue(
    value: number,
    kind: ReportedUnitKind,
    scales: ReportedStatementScales,
): FormattedReportedValue {
    const isZero = value === 0 || Object.is(value, -0);

    const negative = value < 0;

    const abs = Math.abs(value);

    if (kind === "per_share") {
        if (isZero) return { isUnscaledFallback: false, text: "0.00" };

        const roundedCents = Math.round(abs * 100);

        const digits = roundedCents > 0 ? 2 : firstSignificantFractionDigits(abs, 2);

        const formatted = formatGrouped(abs, digits, digits);

        return { isUnscaledFallback: false, text: negative ? `-${formatted}` : formatted };
    }

    if (kind === "unknown") {
        if (isZero) return { isUnscaledFallback: false, text: "0" };

        const formatted = formatUnscaledPrecision(abs, 4);

        return { isUnscaledFallback: false, text: negative ? `-${formatted}` : formatted };
    }

    const scale = kind === "monetary" ? scales.monetary : scales.shares;

    if (isZero) return { isUnscaledFallback: false, text: "0" };

    const wrapNegative = (formatted: string) => {
        if (!negative) return formatted;

        return kind === "monetary" ? `(${formatted})` : `-${formatted}`;
    };

    const scaledAbs = abs / scale.divisor;

    if (scale.divisor > 1 && Math.round(scaledAbs * 100) === 0) {
        const unscaled = formatUnscaledPrecision(abs, 2);

        return { isUnscaledFallback: true, text: `${wrapNegative(unscaled)} (unscaled)` };
    }

    const formatted = formatUnscaledPrecision(scaledAbs, 2);

    return { isUnscaledFallback: false, text: wrapNegative(formatted) };
}

const UNSCALED_SCALES: ReportedStatementScales = {
    hasMonetary: false,
    hasPerShare: false,
    hasShares: false,
    hasUnknown: true,
    monetary: { divisor: 1, unit: null },
    shares: { divisor: 1, unit: null },
};

/**
 * Formats a single flat-table cell (Summary / Detailed, both bases) using explicit per-value unit evidence:
 * - `unknown` / `ratio`: kept strictly unscaled (never compact-scaled into K/M/B)
 * - `per_share`: 2 decimal places (extending for tiny nonzero values, `0.00` for zero)
 * - `percent` or `is_effective_tax_rate`: compact percent
 * - `money` / `shares`: compact en-US number (preserving `0`)
 */
export function formatFlatCellValue(
    metricId: string,
    cell: { currency?: null | string; unit?: null | string; unitKind?: null | V2UnitKind; value: number },
): string {
    const value = cell.value;

    const isZero = value === 0 || Object.is(value, -0);

    if (metricId === "is_effective_tax_rate") {
        return formatPercentCompact(isZero ? 0 : value);
    }

    const kind = resolveReportedUnitKind({
        concept: metricId,
        currency: cell.currency,
        unit: cell.unit,
        unit_kind: cell.unitKind,
    });

    if (kind === "unknown") {
        return formatReportedValue(value, "unknown", UNSCALED_SCALES).text;
    }

    if (kind === "per_share") {
        return formatReportedValue(value, "per_share", UNSCALED_SCALES).text;
    }

    if (isZero) return "0";

    return formatNumberEnCompact(value);
}

type CurrencyPageInput = {
    data?: ReadonlyArray<V2StatementPeriod>;
    meta: Pick<V2StatementsResponse["meta"], "currency">;
};

function collectStatementCellCurrencies(row: V2StatementPeriod, out: Set<string>) {
    const rowCurrency = row.currency?.trim();

    if (rowCurrency) out.add(rowCurrency.toUpperCase());

    const visitFact = (fact: unknown) => {
        if (!fact || typeof fact !== "object") return;

        if (Array.isArray(fact)) {
            for (const item of fact) visitFact(item);

            return;
        }

        const record = fact as Record<string, unknown>;

        const unitKind = record.unit_kind;

        const currency = typeof record.currency === "string" ? record.currency.trim() : "";

        if (currency && (unitKind === "money" || unitKind === "per_share" || unitKind === undefined)) {
            out.add(currency.toUpperCase());
        }

        if (Array.isArray(record.children)) {
            for (const child of record.children) visitFact(child);
        }
    };

    for (const block of Object.values(row.statements)) {
        if (!block) continue;

        if ("facts" in block && block.facts) {
            if (Array.isArray(block.facts)) {
                visitFact(block.facts);
            }
            else {
                for (const fact of Object.values(block.facts)) visitFact(fact);
            }
        }

        if ("member_facts" in block && Array.isArray(block.member_facts)) {
            for (const member of block.member_facts) visitFact(member);
        }
    }
}

/**
 * Returns every distinct nonblank ISO currency observed across loaded pages (`meta.currency`),
 * period rows (`row.currency`), and monetary/per-share statement cells, sorted alphabetically.
 */
export function statementCurrencies(pages: ReadonlyArray<CurrencyPageInput>): Array<string> {
    const seen = new Set<string>();

    for (const page of pages) {
        const metaCurrency = page.meta.currency?.trim();

        if (metaCurrency) seen.add(metaCurrency.toUpperCase());

        if (page.data) {
            for (const row of page.data) {
                collectStatementCellCurrencies(row, seen);
            }
        }
    }

    return [...seen].sort();
}

/**
 * Returns the reported currency only when every loaded page and period supplies the same nonblank currency
 * and no monetary/per-share cell disagrees. Returns `null` if any page/period is missing/blank or if currencies differ.
 */
export function sharedReportedCurrency(pages: ReadonlyArray<CurrencyPageInput>): null | string {
    if (pages.length === 0) return null;

    for (const page of pages) {
        const metaCurrency = page.meta.currency?.trim() || null;

        if (!metaCurrency) return null;

        if (page.data && page.data.length > 0) {
            for (const row of page.data) {
                const rowCurrency = row.currency?.trim() || null;

                if (rowCurrency && rowCurrency.toUpperCase() !== metaCurrency.toUpperCase()) return null;
            }
        }
    }

    const distinct = statementCurrencies(pages);

    return distinct.length === 1 ? distinct[0] : null;
}

/**
 * Builds the single toolbar scale/currency summary for As-Reported presentation, including exceptions for shares,
 * per-share, and unscaled rows. Uses neutral labels whenever `currency` is null, and notes mixed currencies explicitly
 * when `currencies` contains more than one code.
 */
export function formatStatementScaleNote(
    scales: ReportedStatementScales,
    currency: null | string,
): null | string {
    const parts: Array<string> = [];

    if (scales.hasMonetary) {
        if (currency) {
            parts.push(scales.monetary.unit ? `${currency} in ${scales.monetary.unit}` : `Values in ${currency}`);
        }
        else {
            parts.push(scales.monetary.unit ? `Monetary amounts in ${scales.monetary.unit}` : "Monetary amounts unscaled");
        }
    }

    if (scales.hasShares) {
        const prefix = parts.length === 0 ? "Shares" : "shares";

        parts.push(scales.shares.unit ? `${prefix} in ${scales.shares.unit}` : `${prefix} unscaled`);
    }

    if (scales.hasPerShare) {
        const prefix = parts.length === 0 ? "Per-share" : "per-share";

        parts.push(currency ? `${prefix} in ${currency}` : `${prefix} unscaled`);
    }

    if (scales.hasUnknown) {
        if (parts.length === 0) {
            parts.push("Values unscaled");
        }
        else {
            parts.push("unscaled rows as reported");
        }
    }

    if (parts.length === 0) {
        return currency ? `Values in ${currency}` : null;
    }

    return parts.join(" · ");
}

/** Classifies a TreeRow using explicit per-value evidence before concept fallback. */
export function rowReportedUnitKind(row: TreeRow): ReportedUnitKind {
    if (!row.nodes) return "unknown";

    let resolved: null | ReportedUnitKind = null;

    for (const node of row.nodes.values()) {
        if (typeof node.value !== "number" || !Number.isFinite(node.value)) continue;

        const kind = resolveReportedUnitKind(node);

        if (resolved === null) resolved = kind;
        else if (resolved !== kind) return "unknown";
    }

    if (resolved !== null) return resolved;

    for (const node of row.nodes.values()) {
        if (node.unit_kind !== undefined || node.unit || node.concept) {
            return resolveReportedUnitKind(node);
        }
    }

    return "unknown";
}
