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

    it("keeps a legacy numeric value visible when only its explanation is unknown", () => {
        render(<CagrCell calculation={{ status: "not_evaluated" }} horizon={10} metric="Revenue" period="2025" value={-0.05} />);

        expect(screen.getByRole("button", { name: /-5.*Show calculation explanation/ })).toBeInTheDocument();
    });
});
