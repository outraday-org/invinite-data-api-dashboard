// @vitest-environment jsdom
import type * as React from "react";
import type * as Recharts from "recharts";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2InsiderTrade } from "@/lib/api/types";

import { insiderHistoryColor, InsiderHistoryTooltip, InsiderTradeHistory } from "@/components/charts/insider-trade-history";
import { insiderTradeHistory } from "@/lib/insiders/trade-history";
import { V2_INSIDER_TRADES } from "@/lib/sec/v2-fixtures";

vi.mock("recharts", async (importOriginal) => {
    const original = await importOriginal<typeof Recharts>();

    return {
        ...original,
        ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <original.ResponsiveContainer height={260} width={800}>{children}</original.ResponsiveContainer>,
    };
});

afterEach(cleanup);

let nextTrade = 0;

// Every row its own trade unless a test says otherwise.
const trade = (patch: Partial<V2InsiderTrade>): V2InsiderTrade => ({ ...V2_INSIDER_TRADES.data[0], trade_id: `t${++nextTrade}`, transaction_date: "2026-11-02", ...patch });

describe("InsiderTradeHistory", () => {
    it("keeps person colors and both selections stable across loading/filter transitions, with controls below the description", () => {
        const rows = [
            trade({ owner_cik: "0000000001", reporting_person_name: "Person one", shares: 10 }),
            trade({ kind: "purchase", owner_cik: "0000000002", reporting_person_name: "Person two", shares: 20 }),
        ];

        const { container, rerender } = render(<InsiderTradeHistory rows={rows} />);

        fireEvent.click(screen.getByRole("button", { name: "Daily" }));

        fireEvent.click(screen.getByRole("button", { name: "Bar" }));

        const legend = screen.getByRole("list", { name: "Insider colors" });

        const color = within(legend).getByText("Person one").closest("li")?.querySelector("[aria-hidden]")?.getAttribute("style");

        const otherColor = within(legend).getByText("Person two").closest("li")?.querySelector("[aria-hidden]")?.getAttribute("style");

        expect(color).toBeTruthy();

        expect(color).not.toBe(otherColor);

        expect(container.querySelector("figcaption")?.contains(screen.getByRole("button", { name: "Bar" }))).toBe(false);

        expect((container.querySelector("figcaption")?.compareDocumentPosition(screen.getByRole("group", { name: "Insider history aggregation" })) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        rerender(<InsiderTradeHistory rows={[]} />);

        expect(screen.queryByText("Insider trading history")).not.toBeInTheDocument();

        rerender(<InsiderTradeHistory rows={[trade({ owner_cik: "0000000003", reporting_person_name: "Additional", shares: 4 }), ...[...rows].reverse()]} />);

        expect(screen.getByRole("button", { name: "Bar" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByRole("button", { name: "Daily" })).toHaveAttribute("aria-pressed", "true");

        expect(within(screen.getByRole("list", { name: "Insider colors" })).getByText("Person one").closest("li")?.querySelector("[aria-hidden]")?.getAttribute("style")).toBe(color);

        const hues = ["0000000001", "0000000002"].map(id => Number(insiderHistoryColor(id).match(/\d+/)?.[0]));

        const difference = Math.abs(hues[0] - hues[1]);

        expect(Math.min(difference, 360 - difference)).toBeGreaterThan(15);
    });

    it("independently switches daily buys and negative sells between line and bar, with daily tooltips and loaded updates", async () => {
        const rows = [
            trade({ kind: "purchase", owner_cik: "1", reporting_person_name: "Buyer Jane", shares: 20 }),
            trade({ kind: "sale", owner_cik: "2", reporting_person_name: "Seller Sam", shares: 10 }),
            trade({ kind: "purchase", owner_cik: "3", reporting_person_name: "Earlier", shares: 5, transaction_date: "2026-11-01" }),
        ];

        const { container, rerender } = render(<InsiderTradeHistory rows={rows} />);

        fireEvent.click(screen.getByRole("button", { name: "Daily" }));

        expect(screen.getByRole("button", { name: "Daily" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByRole("button", { name: "Line" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.queryByText("Start", { selector: "tspan" })).not.toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-line")).toHaveLength(2);

        expect(screen.getByText("Bought", { selector: ".recharts-legend-item-text" })).toBeInTheDocument();

        expect(screen.getByText("Sold", { selector: ".recharts-legend-item-text" })).toBeInTheDocument();

        expect(screen.getByText("-10", { selector: "tspan" })).toBeInTheDocument();

        const chart = screen.getByRole("application");

        fireEvent.focus(chart);

        fireEvent.keyDown(chart, { key: "ArrowRight" });

        fireEvent.keyDown(chart, { key: "ArrowRight" });

        await waitFor(() => expect(screen.getByText("Daily net quantity")).toBeInTheDocument());

        expect(screen.getByText("Daily net quantity").nextElementSibling).toHaveTextContent("10");

        expect(screen.getByText("Buyer Jane")).toBeInTheDocument();

        expect(screen.getByText("Seller Sam")).toBeInTheDocument();

        expect(screen.queryByText("Cumulative net quantity")).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Bar" }));

        expect(container.querySelectorAll(".recharts-bar")).toHaveLength(6);

        expect(screen.getByRole("button", { name: "Daily" })).toHaveAttribute("aria-pressed", "true");

        rerender(<InsiderTradeHistory rows={[...rows, trade({ kind: "sale", shares: 50, transaction_date: "2026-10-01" })]} />);

        expect(screen.getByText("4 loaded rows · 4 plotted")).toBeInTheDocument();

        expect(screen.getByRole("button", { name: "Daily" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByRole("button", { name: "Bar" })).toHaveAttribute("aria-pressed", "true");

        expect(container.querySelectorAll(".recharts-bar")).toHaveLength(8);

        fireEvent.click(screen.getByRole("button", { name: "Cumulative" }));

        expect(screen.getByRole("button", { name: "Bar" })).toHaveAttribute("aria-pressed", "true");

        expect(container.querySelectorAll(".recharts-bar")).toHaveLength(4);

        expect(screen.getByText("Start", { selector: "tspan" })).toBeInTheDocument();
    });

    it("switches between line and bar without changing the loaded scope", () => {
        const { container } = render(<InsiderTradeHistory rows={[trade({ kind: "sale", shares: 25 })]} />);

        expect(screen.getByRole("button", { name: "Line" })).toHaveAttribute("aria-pressed", "true");

        expect(container.querySelector(".recharts-line")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Bar" }));

        expect(screen.getByRole("button", { name: "Bar" })).toHaveAttribute("aria-pressed", "true");

        expect(container.querySelector(".recharts-bar")).toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-line")).toHaveLength(1);

        expect(screen.getByText("1 loaded row · 1 plotted")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Line" }));

        expect(container.querySelector(".recharts-line")).toBeInTheDocument();
    });

    it("shows loaded scope and updates when pages are loaded or filtered rows replace them", () => {
        const rows = [trade({ shares: 10 }), trade({ shares: 20, transaction_date: null })];

        const { rerender } = render(<InsiderTradeHistory rows={rows} />);

        expect(screen.getByText("2 loaded rows · 1 plotted")).toBeInTheDocument();

        expect(screen.getByText(/1 excluded: transaction date/)).toBeInTheDocument();

        expect(screen.getByText("Start", { selector: "tspan" })).toBeInTheDocument();

        rerender(<InsiderTradeHistory rows={[...rows, trade({ is_derivative: true, kind: "purchase", share_class: null, shares: 30, transaction_date: "2026-10-01" })]} />);

        expect(screen.getByText("3 loaded rows · 1 plotted")).toBeInTheDocument();

        expect(screen.getByText(/1 options, warrants or convertibles \(no shares\)/)).toBeInTheDocument();

        rerender(<InsiderTradeHistory rows={[rows[0]]} />);

        expect(screen.getByText("1 loaded row · 1 plotted")).toBeInTheDocument();

        expect(screen.queryByText(/excluded:/)).not.toBeInTheDocument();
    });

    it("exposes the day's sellers and full quantities via the actual chart keyboard tooltip", async () => {
        render(<InsiderTradeHistory rows={[trade({ kind: "sale", reporting_person_name: "Seller Jane", shares: 12500 })]} />);

        const chart = screen.getByRole("application");

        fireEvent.focus(chart);

        fireEvent.keyDown(chart, { key: "ArrowRight" });

        fireEvent.keyDown(chart, { key: "ArrowRight" });

        await waitFor(() => expect(screen.getByText("Seller Jane")).toBeInTheDocument());

        expect(screen.getByText("Sold 12,500")).toBeInTheDocument();

        expect(screen.getByText("-12,500")).toBeInTheDocument();
    });

    it("lists every contributor with both sides rather than hiding offsetting trades or truncating owners", () => {
        const rows = Array.from({ length: 20 }, (_, index) => trade({ kind: "sale", owner_cik: String(index), reporting_person_name: `Insider ${index}`, shares: 10 }));

        rows.push(trade({ kind: "purchase", owner_cik: "0", reporting_person_name: "Insider 0", shares: 4 }));

        const point = insiderTradeHistory(rows).points[1];

        render(<InsiderHistoryTooltip point={point} />);

        const list = screen.getByRole("list", { name: "Insider activity on this day" });

        expect(within(list).getAllByRole("listitem")).toHaveLength(20);

        expect(within(list).getByText("Bought 4")).toBeInTheDocument();

        expect(within(list).getByText("Insider 19")).toBeInTheDocument();

        expect(screen.getByText("-196")).toBeInTheDocument();
    });

    it("shows an honest unplottable state and hides the initial empty chart", () => {
        const { rerender } = render(<InsiderTradeHistory rows={[trade({ transaction_date: null })]} />);

        expect(screen.getByText("1 loaded row · 0 plotted")).toBeInTheDocument();

        expect(screen.getByText(/No loaded open-market purchase or sale has/)).toBeInTheDocument();

        expect(screen.queryByRole("application")).not.toBeInTheDocument();

        rerender(<InsiderTradeHistory rows={[]} />);

        expect(screen.queryByText("Insider trading history")).not.toBeInTheDocument();
    });

    it("offers a choice of share class where the rows hold two, and none for one", () => {
        const classB = trade({ kind: "purchase", share_class: "Class B", shares: 1445, total: 750_825 });

        const { rerender } = render(<InsiderTradeHistory rows={[classB]} />);

        expect(screen.queryByRole("group", { name: "Share class" })).not.toBeInTheDocument();

        rerender(<InsiderTradeHistory rows={[classB, trade({ is_derivative: true, kind: "purchase", share_class: "Class A", shares: 25, total: 18_600_000 })]} />);

        const choice = screen.getByRole("group", { name: "Share class" });

        expect(within(choice).getByRole("button", { name: "Class A" })).toHaveAttribute("aria-pressed", "true");

        fireEvent.click(within(choice).getByRole("button", { name: "Class B" }));

        expect(screen.getByText(/Class B only: share counts of different classes are not added/)).toBeInTheDocument();
    });
});
