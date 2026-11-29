// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DateInput } from "@/components/ui/date-input";

afterEach(cleanup);

describe("DateInput", () => {
    it("keeps intermediate dates local and commits only the final date on blur", () => {
        const onValueCommit = vi.fn();

        const { rerender } = render(<DateInput aria-label="Date" onValueCommit={onValueCommit} value="2026-01-01" />);

        const input = screen.getByLabelText("Date");

        fireEvent.change(input, { target: { value: "0002-01-01" } });

        fireEvent.change(input, { target: { value: "2025-01-01" } });

        // An unrelated render must preserve the edit without applying it.
        rerender(<DateInput aria-label="Date" onValueCommit={onValueCommit} value="2026-01-01" />);

        expect(input).toHaveProperty("value", "2025-01-01");

        expect(onValueCommit).not.toHaveBeenCalled();

        fireEvent.blur(input);

        expect(onValueCommit).toHaveBeenCalledExactlyOnceWith("2025-01-01");

        rerender(<DateInput aria-label="Date" onValueCommit={onValueCommit} value="2025-01-01" />);

        fireEvent.blur(input);

        expect(onValueCommit).toHaveBeenCalledTimes(1);
    });

    it("replaces a pending edit when the date changes externally", () => {
        const onValueCommit = vi.fn();

        const { rerender } = render(<DateInput aria-label="Date" onValueCommit={onValueCommit} value="2026-01-01" />);

        const input = screen.getByLabelText("Date");

        fireEvent.change(input, { target: { value: "2025-01-01" } });

        rerender(<DateInput aria-label="Date" onValueCommit={onValueCommit} value="" />);

        expect(input).toHaveProperty("value", "");

        fireEvent.blur(input);

        expect(onValueCommit).not.toHaveBeenCalled();
    });

    it("does not apply an invalid date on blur", () => {
        const onValueCommit = vi.fn();

        render(<DateInput aria-label="Date" min="2020-01-01" onValueCommit={onValueCommit} value="2026-01-01" />);

        const input = screen.getByLabelText("Date");

        fireEvent.change(input, { target: { value: "0002-01-01" } });

        fireEvent.blur(input);

        expect(onValueCommit).not.toHaveBeenCalled();
    });
});
