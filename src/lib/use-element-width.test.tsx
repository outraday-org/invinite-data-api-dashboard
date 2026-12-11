// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useElementWidth } from "./use-element-width";

function Probe() {
    const [ref, width] = useElementWidth<HTMLDivElement>();

    return <div data-testid="probe" ref={ref}>{width}</div>;
}

afterEach(() => {
    cleanup();

    vi.unstubAllGlobals();

    vi.restoreAllMocks();
});

describe("useElementWidth", () => {
    it("measures on mount and again on every resize; disconnects on unmount", () => {
        let width = 640;

        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ width }) as DOMRect);

        const observers: Array<{ callback: () => void; disconnect: ReturnType<typeof vi.fn> }> = [];

        vi.stubGlobal("ResizeObserver", class {
            disconnect = vi.fn();

            observe = vi.fn();

            constructor(public callback: () => void) {
                observers.push(this);
            }
        });

        const { unmount } = render(<Probe />);

        expect(screen.getByTestId("probe")).toHaveProperty("textContent", "640");

        width = 980.4;

        act(() => observers[0].callback());

        expect(screen.getByTestId("probe")).toHaveProperty("textContent", "980");

        unmount();

        expect(observers[0].disconnect).toHaveBeenCalled();
    });

    it("measures once where ResizeObserver is missing", () => {
        vi.stubGlobal("ResizeObserver", undefined);

        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ width: 300 }) as DOMRect);

        render(<Probe />);

        expect(screen.getByTestId("probe")).toHaveProperty("textContent", "300");
    });
});
