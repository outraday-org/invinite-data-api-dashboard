// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { exportFlowPng, flowPngFileName, inlineSvgStyles } from "./export-png";

const saveBlob = vi.hoisted(() => vi.fn());

vi.mock("@/lib/download", () => ({ saveBlob }));

afterEach(() => {
    vi.unstubAllGlobals();

    vi.restoreAllMocks();

    document.body.innerHTML = "";
});

function svgFixture() {
    document.body.innerHTML = `<svg class="block"><g><rect class="fill" style="fill: rgb(42, 120, 214); fill-opacity: 0.5"></rect><text style="fill: rgb(17, 17, 17); font-size: 12px">Net sales</text></g></svg>`;

    return document.querySelector("svg")!;
}

describe("flowPngFileName", () => {
    it("names ticker, statement, basis and the fiscal period (no quarter for annual)", () => {
        expect(flowPngFileName({ basis: "as-reported", fiscalQuarter: 2, fiscalYear: 2026, period: "quarterly", statement: "balance-sheet", ticker: "MSFT" })).toBe("MSFT-balance-sheet-as-reported-FY2026Q2.png");

        expect(flowPngFileName({ basis: "standardized", fiscalQuarter: 4, fiscalYear: 2026, period: "annual", statement: "cash-flow", ticker: "AAPL" })).toBe("AAPL-cash-flow-standardized-FY2026.png");
    });
});

describe("inlineSvgStyles", () => {
    it("copies computed colours and fonts inline, drops classes, leaves the source untouched", () => {
        const svg = svgFixture();

        const clone = inlineSvgStyles(svg);

        const rect = clone.querySelector("rect")!;

        expect(rect.getAttribute("class")).toBeNull();

        expect(rect.getAttribute("style")).toContain("fill:rgb(42, 120, 214)");

        expect(rect.getAttribute("style")).toContain("fill-opacity:0.5");

        expect(clone.querySelector("text")!.getAttribute("style")).toContain("font-size:12px");

        expect(clone.getAttribute("xmlns")).toBe("http://www.w3.org/2000/svg");

        expect(svg.querySelector("rect")!.getAttribute("class")).toBe("fill");
    });

    it("never writes an unresolved var(--…)", () => {
        document.body.innerHTML = `<svg><rect style="fill: var(--series-1)"></rect></svg>`;

        vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ getPropertyValue: (name: string) => (name === "fill" ? "var(--series-1)" : "") }) as unknown as CSSStyleDeclaration);

        const clone = inlineSvgStyles(document.querySelector("svg")!);

        expect(clone.querySelector("rect")!.getAttribute("style")).toBeNull();
    });
});

describe("exportFlowPng", () => {
    it("draws the SVG on a 2× canvas over the theme background and saves the PNG", async () => {
        const svg = svgFixture();

        vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ height: 300, width: 400 } as DOMRect);

        const sources: Array<string> = [];

        vi.stubGlobal("Image", class {
            onload: (() => void) | null = null;

            set src(value: string) {
                sources.push(value);

                queueMicrotask(() => this.onload?.());
            }
        });

        const context = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "", scale: vi.fn() };

        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);

        const blob = new Blob(["png"], { type: "image/png" });

        const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
            expect([this.width, this.height]).toEqual([800, 600]);

            callback(blob);
        });

        await exportFlowPng(svg, "AAPL-income-statement-as-reported-FY2026Q4.png");

        expect(sources[0]).toMatch(/^data:image\/svg\+xml;charset=utf-8,/u);

        expect(decodeURIComponent(sources[0])).toContain("Net sales");

        expect(context.scale).toHaveBeenCalledWith(2, 2);

        expect(context.fillRect).toHaveBeenCalledWith(0, 0, 800, 600);

        expect(toBlob).toHaveBeenCalled();

        expect(saveBlob).toHaveBeenCalledWith(blob, "AAPL-income-statement-as-reported-FY2026Q4.png");
    });
});
