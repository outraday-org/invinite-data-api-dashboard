// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useV2GuidanceInfinite } from "@/lib/api/queries";
import { GUIDANCE_POINT_VALUES, QUALITATIVE_GUIDANCE, SYNTHETIC_WITHDRAWAL } from "@/lib/earnings/extraction-fixtures";
import { NVDA_REVENUE_HISTORY } from "@/lib/earnings/o7-earnings-fixtures";
import { GuidanceHistoryPanel } from "@/routes/$ticker/earnings-calls/-components/tabs/guidance-history-panel";
import { KpiHistoryView } from "@/routes/$ticker/earnings-calls/-components/tabs/kpi-history-panel";
import { ComparisonView } from "@/routes/$ticker/earnings-calls/-components/tabs/metrics-diff-tab";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, params, to }: { children: React.ReactNode; params: Record<string, string>; to: string }) => (
        <a href={Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}>{children}</a>
    ),
}));

vi.mock("@/lib/api/queries", () => ({ useV2GuidanceInfinite: vi.fn() }));

vi.mock("@/components/ui/dialog", () => {
    const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;

    return { Dialog: Box, DialogContent: Box, DialogDescription: Box, DialogHeader: Box, DialogTitle: Box };
});

const chart = vi.hoisted(() => ({ area: vi.fn(), data: vi.fn(), line: vi.fn(), yAxis: vi.fn() }));

vi.mock("recharts", async importOriginal => ({
    ...await importOriginal<object>(),
    Area: (props: unknown) => {
        chart.area(props);

        return null;
    },
    ComposedChart: ({ children, data }: { children?: React.ReactNode; data: unknown }) => {
        chart.data(data);

        return children;
    },
    Line: (props: unknown) => {
        chart.line(props);

        return null;
    },
    ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => children,
    ScatterChart: () => null,
    Tooltip: () => null,
    XAxis: () => null,
    YAxis: (props: unknown) => {
        chart.yAxis(props);

        return null;
    },
}));

afterEach(cleanup);

it("guidance history keeps the inactive parent ticker instead of the stored event ticker", () => {
    const target = { basis: QUALITATIVE_GUIDANCE.basis, currency: null, label: "Revenue", metric: "revenue", periodKind: QUALITATIVE_GUIDANCE.period_kind, periodLabel: "Q1 FY2027", statementKind: "outlook" as const, unit: null };

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: [{ ...QUALITATIVE_GUIDANCE, company: { ...QUALITATIVE_GUIDANCE.company, ticker: "REUSED" } }] }] },
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    const { rerender } = render(<GuidanceHistoryPanel company="0001739445" historicalTicker="OLDCO" onClose={vi.fn()} target={target} />);

    expect(screen.getByRole("link")).toHaveAttribute("href", `/OLDCO/earnings-calls/${QUALITATIVE_GUIDANCE.event_id}`);

    rerender(<GuidanceHistoryPanel company="0001739445" onClose={vi.fn()} target={target} />);

    expect(screen.getByRole("link")).toHaveAttribute("href", `/REUSED/earnings-calls/${QUALITATIVE_GUIDANCE.event_id}`);
});

it.each([
    { item: GUIDANCE_POINT_VALUES[0], value: "17%" },
    { item: GUIDANCE_POINT_VALUES[1], value: "$0.27" },
    { item: GUIDANCE_POINT_VALUES[2], value: "$300M" },
    { item: GUIDANCE_POINT_VALUES[3], value: "-$300M" },
    { item: GUIDANCE_POINT_VALUES[4], value: "$0" },
    { item: SYNTHETIC_WITHDRAWAL, value: "Guidance withdrawn" },
])("guidance history renders $value with the same outlook as the call table", ({ item, value }) => {
    const metric = item.metric_normalized ?? "";

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: [{ ...item, metric_normalized: metric }] }] },
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    render(<GuidanceHistoryPanel company="0001739445" onClose={vi.fn()} target={{ basis: item.basis, currency: item.currency, label: item.metric ?? metric, metric, periodKind: item.period_kind, periodLabel: item.period_label, statementKind: item.statement_kind, unit: item.unit }} />);

    const table = within(screen.getByRole("table"));

    expect(table.getByRole("columnheader", { name: "Outlook" })).toBeInTheDocument();

    expect(table.getByText(value)).toBeInTheDocument();

    expect(useV2GuidanceInfinite).toHaveBeenCalledWith({
        basis: item.basis,
        company: "0001739445",
        limit: 200,
        metric,
        periodKind: item.period_kind,
        sort: "-conference_date",
        statementKind: item.statement_kind ?? "unclassified",
    });
});

it("plots the selected target period and unit, with gaps for incomparable and nonnumeric rows", () => {
    const selected = {
        ...GUIDANCE_POINT_VALUES[0],
        currency: "USD",
        metric: "Other income and expense, net",
        metric_normalized: "other_income_expense_net",
        midpoint: 300e6,
        unit: "usd",
    };

    const { basis, currency, metric: label, metric_normalized: metric, period_kind: periodKind, period_label: periodLabel, unit } = selected;

    const target = { basis, currency, label, metric, periodKind, periodLabel, statementKind: selected.statement_kind, unit };

    const rows = [
        { ...selected, currency: "EUR", id: "eu", midpoint: 700e6 },
        { ...selected, id: "other-period", midpoint: 600e6, period_label: "Q2 FY2027" },
        { ...selected, id: "new", midpoint: 450e6 },
        { ...selected, direction: "withdrawn", id: "withdrawn", midpoint: null, prior_item_id: "prior" },
        { ...selected, id: "middle", midpoint: 400e6 },
        { ...selected, id: "statement", midpoint: null, statement_text: "Uncertain conditions" },
        { ...selected, id: "unknown", midpoint: null },
        { ...selected, currency: null, id: "percent", midpoint: 17, unit: "pct" },
        { ...selected, id: "zero", midpoint: 0 },
        { ...selected, id: "negative", midpoint: -300e6 },
        { ...selected, id: "bound-with-midpoint", low: 200e6, midpoint: 250e6 },
        { ...selected, high: 150e6, id: "bound-without-midpoint", midpoint: null },
        { ...selected, high: 20.8e9, id: "range", low: 20.4e9, midpoint: null },
    ];

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: rows }] },
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    render(<GuidanceHistoryPanel company="0000320193" onClose={vi.fn()} target={target} />);

    expect(screen.getByText("Other income and expense, net guidance history")).toBeInTheDocument();

    expect(screen.getByRole("region", { name: "Outlook for Q1 FY2027" })).toBeInTheDocument();

    expect(screen.getByText("Q2 FY2027")).toBeInTheDocument();

    expect(screen.getByText("€700M")).toBeInTheDocument();

    expect(chart.data.mock.lastCall?.[0].map((point: { midpoint: null | number }) => point.midpoint)).toEqual([
        null, null, 250e6, -300e6, 0, null, null, null, 400e6, null, 450e6, null,
    ]);

    expect(chart.data.mock.lastCall?.[0][0].band).toEqual([20.4e9, 20.8e9]);

    expect(chart.yAxis.mock.lastCall?.[0].tickFormatter(450e6)).toBe("$450M");

    expect(chart.area).toHaveBeenLastCalledWith(expect.objectContaining({ connectNulls: false }));

    expect(chart.line).toHaveBeenLastCalledWith(expect.objectContaining({ connectNulls: false }));
});

it("asks the clicked item's exact kind, null as unclassified, and keeps same-period custom metrics apart", () => {
    const custom = {
        ...GUIDANCE_POINT_VALUES[0],
        metric: "Greater China mix",
        metric_normalized: "other:greater-china-mix",
        midpoint: 19,
        statement_kind: null,
        unit: "pct",
    };

    const rows = [
        { ...custom, conference_date: "2026-10-30T21:00:00Z", id: "a" },
        { ...custom, id: "b-other-metric", metric_normalized: "other:greater-china-mix--0123456789abcdef01234567", midpoint: 99 },
        { ...custom, id: "c-known-kind", midpoint: 77, statement_kind: "outlook" as const },
        { ...custom, conference_date: "2026-07-30T21:00:00Z", id: "d", midpoint: 18 },
        { ...custom, conference_date: "2026-07-30T21:00:00Z", id: "e", midpoint: 18 },
    ];

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: rows }] },
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(
        <GuidanceHistoryPanel
            company="0000320193"
            onClose={vi.fn()}
            target={{ basis: custom.basis, currency: null, label: "Greater China mix", metric: custom.metric_normalized, periodKind: custom.period_kind, periodLabel: custom.period_label, statementKind: null, unit: "pct" }}
        />,
    );

    expect(useV2GuidanceInfinite).toHaveBeenLastCalledWith(expect.objectContaining({ metric: "other:greater-china-mix", statementKind: "unclassified" }));

    expect(screen.getByText(/Unclassified · /)).toBeInTheDocument();

    // Different metric key and a known kind are gaps on the line, never plotted into this series; no duplicate row keys.
    expect(chart.data.mock.lastCall?.[0].map((point: { midpoint: null | number }) => point.midpoint)).toEqual([18, 18, null, null, 19]);

    expect(errors).not.toHaveBeenCalledWith(expect.stringContaining("same key"), expect.anything(), expect.anything());

    errors.mockRestore();
});

it("describes a declared dividend as a declaration, never a payment, and plots only its own kind", () => {
    const dividend = GUIDANCE_POINT_VALUES[1];

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: [dividend, { ...dividend, id: "intent", midpoint: 0.3, statement_kind: "capital_allocation_intent" as const }] }] },
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    render(
        <GuidanceHistoryPanel
            company="0000320193"
            onClose={vi.fn()}
            target={{ basis: dividend.basis, currency: "USD", label: "Dividend per share", metric: "dividend_per_share", periodKind: dividend.period_kind, periodLabel: dividend.period_label, statementKind: "dividend_declared", unit: "usd" }}
        />,
    );

    expect(screen.getByText(/Declared dividend · .*A declared dividend, not a payment\./)).toBeInTheDocument();

    expect(useV2GuidanceInfinite).toHaveBeenLastCalledWith(expect.objectContaining({ statementKind: "dividend_declared" }));

    expect(chart.data.mock.lastCall?.[0].map((point: { midpoint: null | number }) => point.midpoint)).toEqual([null, 0.27]);
});

it("gives a withdrawal and a numberless statement a break in the line", () => {
    const base = { ...GUIDANCE_POINT_VALUES[0], statement_kind: "outlook" as const };

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: [
            { ...base, id: "n", midpoint: 16 },
            { ...base, direction: "withdrawn" as const, id: "w", midpoint: null, prior_item_id: "p" },
            { ...base, id: "q", midpoint: null, qualifier: "directional" as const, statement_text: "Slightly higher" },
            { ...base, id: "o", midpoint: 18 },
        ] }] },
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    render(
        <GuidanceHistoryPanel
            company="0000320193"
            onClose={vi.fn()}
            target={{ basis: base.basis, currency: null, label: "Tax rate", metric: "tax_rate", periodKind: base.period_kind, periodLabel: base.period_label, statementKind: "outlook", unit: "pct" }}
        />,
    );

    expect(chart.data.mock.lastCall?.[0].map((point: { midpoint: null | number }) => point.midpoint)).toEqual([18, null, null, 16]);

    expect(chart.line).toHaveBeenLastCalledWith(expect.objectContaining({ connectNulls: false }));
});

it("retains loaded rows when a history page fails and retries the failed page on request", () => {
    const item = GUIDANCE_POINT_VALUES[0];

    const fetchNextPage = vi.fn();

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: [{ data: [item] }] },
        error: new Error("Page failed"),
        fetchNextPage,
        hasNextPage: true,
        isFetchNextPageError: true,
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    render(
        <GuidanceHistoryPanel
            company="0000320193"
            onClose={vi.fn()}
            target={{
                basis: item.basis,
                currency: item.currency,
                label: "Tax rate",
                metric: "tax_rate",
                periodKind: item.period_kind,
                periodLabel: item.period_label,
                statementKind: item.statement_kind,
                unit: item.unit,
            }}
        />,
    );

    expect(screen.getByText("17%")).toBeInTheDocument();

    expect(screen.getByText("Page failed")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(fetchNextPage).toHaveBeenCalledOnce();
});

it("keeps an explicit continuation after the automatic history page limit", () => {
    const fetchNextPage = vi.fn();

    vi.mocked(useV2GuidanceInfinite).mockReturnValue({
        data: { pages: Array.from({ length: 10 }, () => ({ data: [] })) },
        fetchNextPage,
        hasNextPage: true,
    } as unknown as ReturnType<typeof useV2GuidanceInfinite>);

    render(
        <GuidanceHistoryPanel
            company="0000320193"
            onClose={vi.fn()}
            target={{
                basis: "unknown",
                currency: null,
                label: "Tax rate",
                metric: "tax_rate",
                periodKind: "quarter",
                periodLabel: "Q1 FY2027",
                statementKind: "outlook",
                unit: "pct",
            }}
        />,
    );

    expect(screen.queryByText("No history for this metric")).not.toBeInTheDocument();

    expect(fetchNextPage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(fetchNextPage).toHaveBeenCalledOnce();
});

it("KPI history keeps the inactive parent ticker while preserving listed stored-ticker links", () => {
    const mention = { ...NVDA_REVENUE_HISTORY[0], company: { ...NVDA_REVENUE_HISTORY[0].company, ticker: "REUSED" } };

    const props = { company: "0001739445", error: null, isLoading: false, mentions: [mention], onSortChange: vi.fn(), sort: "-conference_date" as const };

    const { rerender } = render(<KpiHistoryView {...props} historicalTicker="OLDCO" />);

    expect(screen.getByRole("link")).toHaveAttribute("href", `/OLDCO/earnings-calls/${mention.event_id}`);

    rerender(<KpiHistoryView {...props} />);

    expect(screen.getByRole("link")).toHaveAttribute("href", `/REUSED/earnings-calls/${mention.event_id}`);
});

it("the prior-call comparison link retains inactive scope without changing its listed default", () => {
    const data: React.ComponentProps<typeof ComparisonView>["data"] = {
        dropped_topics: [],
        event: { cik: "0001739445", conference_date: "2026-10-30T21:00:00Z", event_id: "11111111-1111-4111-8111-111111111111", symbol: "REUSED" },
        hedging: { change: null, level: null },
        new_topics: [],
        numeric_specificity: { change: null, level: null },
        prior_event: { conference_date: "2026-07-30T21:00:00Z", event_id: "22222222-2222-4222-8222-222222222222" },
        similarity: null,
        slide_diff: null,
        summary: null,
        tone_shift: null,
        uncertainty: { change: null, level: null },
    };

    const { rerender } = render(<ComparisonView data={data} error={null} historicalTicker="OLDCO" isLoading={false} symbol="REUSED" />);

    expect(screen.getByRole("link")).toHaveAttribute("href", `/OLDCO/earnings-calls/${data.prior_event?.event_id}`);

    rerender(<ComparisonView data={data} error={null} isLoading={false} symbol="REUSED" />);

    expect(screen.getByRole("link")).toHaveAttribute("href", `/REUSED/earnings-calls/${data.prior_event?.event_id}`);
});
