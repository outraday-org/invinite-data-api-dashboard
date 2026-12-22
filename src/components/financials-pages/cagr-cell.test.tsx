// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { V2_CAGR_CALCULATIONS } from "@/lib/financials/v2-fixtures";

import { CagrCell, cagrExplanation } from "./cagr-cell";

afterEach(cleanup);

describe("CAGR calculation disclosure", () => {
    it("labels every generated variant, directions and unknown metadata distinctly", () => {
        const calculations = V2_CAGR_CALCULATIONS.data[0].calculations!;

        expect(Object.fromEntries(Object.entries(calculations).map(([metric, calculation]) => [metric, cagrExplanation(calculation).label]))).toEqual({
            computed_negative: "Computed", computed_zero: "Computed", history: "N/M", invalid: "Unavailable",
            legacy: "Not evaluated", missing: "Data missing", negative: "N/M", numeric: "Unavailable",
            sign_down: "+ → −", sign_up: "− → +", zero: "N/M",
        });

        expect(cagrExplanation(undefined).label).toBe("Not evaluated");

        expect(cagrExplanation(calculations.history).reason).toContain("company-history boundary");

        expect(cagrExplanation({ end: { fact_id: null, fiscal_quarter: 4, fiscal_year: 2025, unit: null, value: null }, missing: ["start", "end"], start: { fact_id: null, fiscal_quarter: 4, fiscal_year: 2020, unit: null, value: null }, status: "missing_input" }).reason).toContain("start and end");
    });

    it("keyboard and touch-capable button disclose raw operands without opening the surrounding chart row", async () => {
        const openChart = vi.fn();

        render(
            <div onClick={openChart} onKeyDown={openChart} role="button" tabIndex={0}>
                <CagrCell calculation={V2_CAGR_CALCULATIONS.data[0].calculations!.missing} horizon={5} metric="Cash flow" period="2025" value={undefined} />
            </div>,
        );

        const trigger = screen.getByRole("button", { name: /Cash flow.*Show calculation explanation/ });

        trigger.focus();

        expect(trigger).toHaveFocus();

        fireEvent.keyDown(trigger, { key: "Enter" });

        // Native button activation dispatches click for keyboard and touch; browser verification covers both devices.
        fireEvent.click(trigger);

        expect(await screen.findByText(/endpoint data is missing/)).toBeInTheDocument();

        expect(screen.getByText("Start · FY2020 Q4")).toBeInTheDocument();

        expect(screen.getByText(/Value unavailable/)).toBeInTheDocument();

        expect(screen.getByText("50 USD")).toBeInTheDocument();

        expect(screen.getByText("Fact selected-end-fact")).toBeInTheDocument();

        expect(openChart).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        expect(openChart).not.toHaveBeenCalled();
    });

    it("renders a plain number for an unevaluated or absent calculation with a value", () => {
        const { container, rerender } = render(<CagrCell calculation={{ status: "not_evaluated" }} horizon={10} metric="Revenue" period="2025" value={0.1418} />);

        expect(screen.queryByRole("button")).toBeNull();

        expect(container).toHaveTextContent(/14\.18/);

        expect(container.querySelector(".underline")).toBeNull();

        rerender(<CagrCell horizon={10} metric="Revenue" period="2025" value={0.1418} />);

        expect(screen.queryByRole("button")).toBeNull();

        expect(container).toHaveTextContent(/14\.18/);
    });

    it("renders a plain labelled dash for an unevaluated or absent calculation without a value", () => {
        const { container, rerender } = render(<CagrCell calculation={{ status: "not_evaluated" }} horizon={5} metric="Revenue" period="2025" value={undefined} />);

        expect(screen.queryByRole("button")).toBeNull();

        expect(screen.getByLabelText("Revenue, 2025, 5-year CAGR: not available")).toHaveTextContent("—");

        rerender(<CagrCell horizon={5} metric="Revenue" period="2025" value={undefined} />);

        expect(screen.getByLabelText("Revenue, 2025, 5-year CAGR: not available")).toHaveTextContent("—");

        expect(container).not.toHaveTextContent("Not evaluated");
    });

    it("keeps the dotted popover trigger for every evaluated status", () => {
        const calculations = V2_CAGR_CALCULATIONS.data[0].calculations!;

        for (const [metric, calculation] of Object.entries(calculations)) {
            if (calculation.status === "not_evaluated") continue;

            const { unmount } = render(<CagrCell calculation={calculation} horizon={5} metric={metric} period="2025" value={0.05} />);

            const trigger = screen.getByRole("button", { name: /Show calculation explanation/ });

            expect(trigger.className).toContain("underline");

            unmount();
        }
    });

    it("shows the N/M footnote only for an N/M explanation", async () => {
        const calculations = V2_CAGR_CALCULATIONS.data[0].calculations!;

        const { unmount } = render(<CagrCell calculation={calculations.zero} horizon={5} metric="Zero" period="2025" value={undefined} />);

        fireEvent.click(screen.getByRole("button", { name: /Show calculation explanation/ }));

        expect(await screen.findByText(/N\/M means CAGR is not meaningful/)).toBeInTheDocument();

        unmount();

        render(<CagrCell calculation={calculations.missing} horizon={5} metric="Missing" period="2025" value={undefined} />);

        fireEvent.click(screen.getByRole("button", { name: /Show calculation explanation/ }));

        expect(await screen.findByText(/endpoint data is missing/)).toBeInTheDocument();

        expect(screen.queryByText(/N\/M means/)).toBeNull();
    });

    it("renders quality markers, keyboard labels, QualityBadge and reason codes in plain and expanded CAGR cells", async () => {
        const openChart = vi.fn();

        const computed = V2_CAGR_CALCULATIONS.data[0].calculations!.computed_negative;

        const { unmount } = render(
            <div onClick={openChart} onKeyDown={openChart} role="button" tabIndex={0}>
                <CagrCell
                    calculation={computed}
                    horizon={5}
                    metric="Diluted EPS (5Y CAGR)"
                    period="2025"
                    quality="estimated"
                    reasonCodes={["inherited_estimate"]}
                    value={-0.1}
                />
            </div>,
        );

        const trigger = screen.getByRole("button", { name: /Diluted EPS \(5Y CAGR\), 2025, 5-year CAGR: -10\.00% \(Estimated\. At least one used operand is estimated/ });

        expect(trigger.querySelector("[data-quality-marker=\"estimated\"]")).toHaveTextContent("≈");

        fireEvent.click(trigger);

        expect(await screen.findByTestId("cagr-quality-reasons")).toHaveTextContent(/inherited_estimate/);

        expect(screen.getByText("Estimated")).toBeInTheDocument();

        expect(openChart).not.toHaveBeenCalled();

        unmount();

        // Plain unevaluated / legacy cell with explicit null (unknown) quality shows ? and accessible description.
        const { container } = render(
            <CagrCell
                calculation={{ status: "not_evaluated" }}
                horizon={5}
                metric="Revenue (5Y CAGR)"
                period="2025"
                quality={null}
                reasonCodes={["not_evaluated"]}
                value={-0.05}
            />,
        );

        expect(container.querySelector("[data-quality-marker=\"unknown\"]")).toHaveTextContent("?");

        expect(container.querySelector(".sr-only")).toHaveTextContent(/Unknown quality/);
    });
});
