// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FlowGraph } from "@/lib/financials/flow/types";

import { FlowDiagram } from "./flow-diagram";

beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 600, width: 1000 } as DOMRect);
});

afterEach(() => {
    cleanup();

    vi.restoreAllMocks();
});

describe("FlowDiagram served amounts", () => {
    it.each([
        [-5, 5, 5, "-$5"],
        [30, 60, 60, "$30"],
        [1000, 997, 997, "$1,000"],
        [10.125, 10.125, 10.125, "$10.125"],
    ])("shows served %s, not ribbon magnitude %s, in accessibility, labels and hover", (value, target, magnitude, expected) => {
        const graph: FlowGraph = {
            links: [{ source: "A", target: "T", value: magnitude }],
            nodes: [
                { id: "A", kind: "source", label: "Component", parent: "T", value },
                { id: "T", kind: "total", label: "Total", value: target },
            ],
            notes: [],
        };

        const { container } = render(<FlowDiagram currency="USD" graph={graph} title="Exact amounts" />);

        const node = screen.getByRole("img", { name: new RegExp(`^Component: ${expected.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")},`, "u") });

        fireEvent.focus(node);

        expect(screen.getByRole("tooltip")).toHaveTextContent(expected);

        const clone = container.querySelector("svg")!.cloneNode(true) as SVGSVGElement;

        expect(clone.querySelector("[aria-label^=\"Component:\"]")).toHaveAttribute("aria-label", node.getAttribute("aria-label"));

        // The PNG serializer clones this same SVG; its text keeps the corrected signed compact label.
        if (value === -5) expect(clone.textContent).toContain("-$5");

        expect(screen.getByRole("table")).toHaveTextContent(magnitude.toLocaleString("en-US", { maximumFractionDigits: 20 }));
    });
});
