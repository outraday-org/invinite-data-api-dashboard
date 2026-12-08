// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { SwitchControl } from "./switch-control";

afterEach(cleanup);

it("exposes a named native switch with a checked thumb and does not submit its host form", () => {
    const submit = vi.fn();

    const change = vi.fn();

    function Host() {
        const [checked, setChecked] = useState(false);

        return (
            <form onSubmit={submit}>
                <SwitchControl
                    checked={checked}
                    id="news-scope"
                    label="Earnings news only"
                    onChange={(next) => {
                        change(next);

                        setChecked(next);
                    }}
                />
            </form>
        );
    }

    render(<Host />);

    const control = screen.getByRole("switch", { name: "Earnings news only" });

    expect(control.tagName).toBe("BUTTON");

    expect(control).toHaveAttribute("type", "button");

    expect(control.tabIndex).toBe(0);

    expect(control).not.toBeChecked();

    expect(control.firstElementChild).toHaveAttribute("data-unchecked");

    expect(change).not.toHaveBeenCalled();

    fireEvent.click(control);

    expect(control).toBeChecked();

    expect(control.firstElementChild).toHaveAttribute("data-checked");

    expect(change).toHaveBeenCalledExactlyOnceWith(true);

    expect(submit).not.toHaveBeenCalled();
});
