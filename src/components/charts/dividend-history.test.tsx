// @vitest-environment jsdom
import type * as React from "react";
import type * as Recharts from "recharts";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2Dividend } from "@/lib/api/types";

import { DividendHistory } from "@/components/charts/dividend-history";

// jsdom has no layout; give the real chart a measurable container.
vi.mock("recharts", async (importOriginal) => {
    const original = await importOriginal<typeof Recharts>();

    return {
        ...original,
        ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <original.ResponsiveContainer height={260} width={800}>{children}</original.ResponsiveContainer>,
    };
});

afterEach(cleanup);

const payment = (day: string, amount: number, currency: null | string = "USD"): V2Dividend => ({
    cash_amount: amount,
    company: null,
    currency,
    declaration_date: day,
    dividend_type: "CD",
    ex_dividend_date: day,
    frequency: 4,
    fund: null,
    pay_date: day,
    record_date: day,
    symbol: "AAPL",
});

describe("DividendHistory", () => {
    it("places both switches below the description and directly above the plot", () => {
        render(<DividendHistory rows={[payment("2024-02-01", 0.2)]} />);

        const description = screen.getByText(/Sum per share of loaded payments/);

        const periodControl = screen.getByRole("group", { name: "Dividend history period" });

        const typeControl = screen.getByRole("group", { name: "Dividend chart type" });

        const caption = description.closest("figcaption");

        expect(caption).not.toContainElement(periodControl);

        expect(caption).not.toContainElement(typeControl);

        expect(caption?.nextElementSibling).toContainElement(periodControl);

        expect(caption?.nextElementSibling).toContainElement(typeControl);

        expect(caption?.nextElementSibling?.nextElementSibling).toContainElement(screen.getByRole("application"));
    });

    it("switches calendar period and includes newly loaded payments without losing the selection", () => {
        const rows = [payment("2024-02-01", 0.2), payment("2024-05-01", 0.3)];

        const { container, rerender } = render(<DividendHistory rows={rows} />);

        expect(screen.getByRole("button", { name: "Quarterly" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByText("2 loaded payments")).toBeInTheDocument();

        expect(screen.getByText("2024 Q1")).toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(2);

        fireEvent.click(screen.getByRole("button", { name: "Annual" }));

        expect(screen.getByRole("button", { name: "Annual" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.queryByText("2024 Q1")).not.toBeInTheDocument();

        expect(screen.getByText("2024", { selector: "tspan" })).toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(1);

        rerender(<DividendHistory incomplete rows={[...rows, payment("2023-02-01", 0.15)]} />);

        expect(screen.getByRole("button", { name: "Annual" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByText("2023", { selector: "tspan" })).toBeInTheDocument();

        expect(screen.getByText("3 loaded payments")).toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(2);

        expect(screen.getByText(/Totals may be incomplete/)).toBeInTheDocument();
    });

    it("draws one currency at a time, the newest payment's first, and prints an unknown one without a symbol", () => {
        const rows = [payment("2025-02-01", 0.2), payment("2026-02-01", 0.97, "CAD"), payment("2026-02-15", 0.9, "CAD"), payment("2024-02-01", 0.3, null)];

        const { container } = render(<DividendHistory rows={rows} />);

        const currencies = screen.getByRole("group", { name: "Dividend currency" });

        expect([...currencies.querySelectorAll("button")].map(button => button.textContent)).toEqual(["CAD", "USD", "Not stated"]);

        expect(screen.getByRole("button", { name: "CAD" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByText("2 of 4 loaded payments")).toBeInTheDocument();

        expect(screen.getByText(/Amounts in CAD\./)).toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(1);

        const axisText = () => [...container.querySelectorAll("text")].map(node => node.textContent).join(" ");

        expect(axisText()).toContain("CA$");

        fireEvent.click(screen.getByRole("button", { name: "Not stated" }));

        expect(screen.getByText(/currency of these payments is not stated/)).toBeInTheDocument();

        expect(axisText()).toMatch(/\d/);

        expect(axisText()).not.toContain("$");
    });

    it("shows no currency switch when every payment is in one currency", () => {
        render(<DividendHistory rows={[payment("2026-02-01", 0.97, "CAD"), payment("2026-05-01", 0.97, "CAD")]} />);

        expect(screen.queryByRole("group", { name: "Dividend currency" })).not.toBeInTheDocument();

        expect(screen.getByText("2 loaded payments")).toBeInTheDocument();
    });

    it("explains the missing annual total when two separate quarters have unstated currencies", () => {
        const { container } = render(<DividendHistory rows={[payment("2025-01-01", 0.3, null), payment("2025-06-01", 0.5, null)]} />);

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(2);

        fireEvent.click(screen.getByRole("button", { name: "Annual" }));

        expect(screen.getByText(/cannot be added/)).toBeInTheDocument();

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(0);
    });

    it("hides the chart when no payments are loaded", () => {
        render(<DividendHistory rows={[]} />);

        expect(screen.queryByText("Dividend history")).not.toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Annual" })).not.toBeInTheDocument();
    });

    it("keeps isolated payments visible in Line mode across more than forty calendar periods", () => {
        const { container } = render(<DividendHistory rows={[payment("2010-02-01", 0.1), payment("2024-05-01", 0.3)]} />);

        fireEvent.click(screen.getByRole("button", { name: "Line" }));

        const dots = container.querySelectorAll(".recharts-line-dot");

        expect(dots).toHaveLength(2);

        expect([...dots].every(dot => Number(dot.getAttribute("r")) > 0)).toBe(true);

        // Isolated points may have move-only subpaths, but no segment should bridge the missing years.
        expect(container.querySelector(".recharts-line-curve")?.getAttribute("d")).not.toMatch(/[LC]/);
    });

    it("switches Bar and Line independently of period and retains loaded history after more payments arrive", () => {
        const rows = [payment("2024-02-01", 0.2), payment("2024-05-01", 0.3)];

        const { container, rerender } = render(<DividendHistory rows={rows} />);

        expect(screen.getByRole("button", { name: "Bar" })).toHaveAttribute("aria-pressed", "true");

        fireEvent.click(screen.getByRole("button", { name: "Annual" }));

        fireEvent.click(screen.getByRole("button", { name: "Line" }));

        expect(screen.getByRole("button", { name: "Line" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByRole("button", { name: "Annual" })).toHaveAttribute("aria-pressed", "true");

        expect(container.querySelector(".recharts-line")).toBeInTheDocument();

        expect(container.querySelector(".recharts-bar")).not.toBeInTheDocument();

        expect(screen.getByText("2 loaded payments")).toBeInTheDocument();

        rerender(<DividendHistory rows={[...rows, payment("2023-02-01", 0.15)]} />);

        expect(screen.getByRole("button", { name: "Line" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByRole("button", { name: "Annual" })).toHaveAttribute("aria-pressed", "true");

        expect(screen.getByText("3 loaded payments")).toBeInTheDocument();

        expect(screen.getByText("2023", { selector: "tspan" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Bar" }));

        expect(screen.getByRole("button", { name: "Annual" })).toHaveAttribute("aria-pressed", "true");

        expect(container.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(2);

        expect(container.querySelector(".recharts-line")).not.toBeInTheDocument();
    });
});
