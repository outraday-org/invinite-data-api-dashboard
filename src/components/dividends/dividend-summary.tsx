/** The prepared dividend summary of one listing (`getDividendSummary`): null is unproven, zero is verified. */
import type { V2DividendSummary } from "@/lib/api/types";

import { RequestErrorState } from "@/components/ui/request-error-state";
import { Section } from "@/components/ui/section";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DASH, formatDay, formatMoney, formatNumber } from "@/lib/format";

type Amount = V2DividendSummary["coverage"]["regular"];
type Years = V2DividendSummary["coverage"]["dividend_paid_years_confirmed"];

function amountNote(value: null | number, coverage: Amount) {
    if (value === null) return "Not proven";

    return coverage.status === "verified_zero" ? "Verified: none paid" : "Trailing twelve months";
}

function yearsText(value: null | number, coverage: Years) {
    if (value === null) return DASH;

    return coverage.status === "lower_bound" ? `At least ${value}` : String(value);
}

function yearsNote(value: null | number, coverage: Years) {
    if (value === null) return "Not proven";

    return coverage.status === "lower_bound" ? "Older history is incomplete" : "Exact";
}

const percent = (value: null | number) => value === null ? DASH : `${formatNumber(value, { maximumFractionDigits: 2 })}%`;

export function DividendSummaryView({ error, isLoading, summary }: {
    error: unknown;
    isLoading: boolean;
    summary: null | V2DividendSummary;
}) {
    if (error) {
        return (
            <RequestErrorState
                error={error}
                notFound={{ badge: "Not covered", title: "No dividend summary for this ticker" }}
                tier={{ badge: "LITE", title: "Your plan does not include the dividend summary" }}
                title="Failed to load the dividend summary"
            />
        );
    }

    if (isLoading) return <p role="status">Loading dividend summary…</p>;

    if (!summary) return null;

    const { coverage, currency } = summary;

    const money = (value: null | number) => formatMoney(value, { currency, maximumFractionDigits: 4 });

    const price = summary.price_date
        ? `Yields use the ${formatDay(summary.price_date)} close${summary.price_provisional ? " (provisional)" : ""}.`
        : "No eligible close, so no yield.";

    const years = (label: string, key: "dividend_growth_years_confirmed" | "dividend_no_cut_years_confirmed" | "dividend_paid_years_confirmed") => (
        <Stat label={label} sub={yearsNote(summary[key], coverage[key])} value={yearsText(summary[key], coverage[key])} />
    );

    return (
        <Section aria-label="Dividend summary" description={`As of ${formatDay(summary.as_of)}. ${price}`} title="Summary">
            <StatGrid>
                <Stat label="Regular dividend per share" sub={amountNote(summary.regular_dividend_per_share, coverage.regular)} value={money(summary.regular_dividend_per_share)} />
                <Stat label="Regular yield" value={percent(summary.regular_dividend_yield)} />
                <Stat label="All-cash dividend per share" sub={amountNote(summary.all_cash_dividend_per_share, coverage.all_cash)} value={money(summary.all_cash_dividend_per_share)} />
                <Stat label="All-cash yield" value={percent(summary.all_cash_dividend_yield)} />
                {years("Years with dividends", "dividend_paid_years_confirmed")}
                {years("Years without a cut", "dividend_no_cut_years_confirmed")}
                {years("Years of growth", "dividend_growth_years_confirmed")}
                <Stat label="Last ex-date" value={formatDay(summary.last_ex_date)} />
                <Stat label="Next ex-date" value={formatDay(summary.next_ex_date)} />
            </StatGrid>
        </Section>
    );
}
