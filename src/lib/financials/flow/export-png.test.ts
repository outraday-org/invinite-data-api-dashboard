// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { embeddedFontCss, exportFlowPng, flowPngFileName, fontFilesFor, inlineSvgStyles, localPaintReference, PNG_SOURCE_HEIGHT, PNG_TITLE_HEIGHT } from "./export-png";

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

describe("gradient bands (?flowColors=node)", () => {
    it("a computed url(…) paint becomes the clone's local reference; stop colours are inlined", () => {
        expect(localPaintReference(`url("http://localhost:3000/AAPL/financials#flow-gradient-r1-0")`)).toBe("url(#flow-gradient-r1-0)");

        expect(localPaintReference(`url("#flow-gradient-r1-0")`)).toBe("url(#flow-gradient-r1-0)");

        expect(localPaintReference("rgb(42, 120, 214)")).toBe("rgb(42, 120, 214)");

        document.body.innerHTML = `<svg><defs><linearGradient id="g-0"><stop offset="0%" stop-color="var(--series-1)"></stop></linearGradient></defs><path stroke="url(#g-0)"></path></svg>`;

        vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
            const values: Record<string, string> = element.tagName === "stop" ? { "stop-color": "rgb(42, 120, 214)" } : element.tagName === "path" ? { stroke: `url("http://localhost/x#g-0")` } : {};

            return { getPropertyValue: (name: string) => values[name] ?? "" } as unknown as CSSStyleDeclaration;
        });

        const clone = inlineSvgStyles(document.querySelector("svg")!);

        const stop = clone.querySelector("stop")!;

        expect(stop.getAttribute("stop-color")).toBeNull();

        expect(stop.getAttribute("style")).toBe("stop-color:rgb(42, 120, 214)");

        expect(clone.querySelector("path")!.getAttribute("stroke")).toBe("url(#g-0)");

        expect(clone.querySelector("path")!.getAttribute("style")).toBe("stroke:url(#g-0)");

        expect(clone.querySelector("linearGradient")!.id).toBe("g-0");
    });
});

describe("embedded font", () => {
    const face = (family: string, src: string, unicodeRange = "", style = "normal") => ({ family, src, style, unicodeRange, weight: "100 700" });

    const faces = [
        face(`"IBM Plex Sans Variable"`, `url("/assets/plex-latin.woff2") format("woff2-variations")`, "U+0000-00FF, U+0131, U+2000-206F"),
        face(`"IBM Plex Sans Variable"`, `url("/assets/plex-cyrillic.woff2") format("woff2-variations")`, "U+0301, U+0400-045F"),
        face(`"IBM Plex Sans Variable"`, `url("/assets/plex-italic.woff2")`, "U+0000-00FF", "italic"),
        face(`"IBM Plex Mono"`, `url("/assets/mono.woff2")`),
    ];

    it("picks the upright Latin faces of the text's first family", () => {
        expect(fontFilesFor(`"IBM Plex Sans Variable", ui-sans-serif, system-ui, sans-serif`, faces).map(file => file.url)).toEqual(["/assets/plex-latin.woff2"]);

        expect(fontFilesFor("Georgia, serif", faces)).toEqual([]);
    });

    it("inlines the font file as a data URL; a failed fetch embeds nothing", async () => {
        // jsdom's Response does not carry a Blob body: a minimal one.
        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ blob: () => Promise.resolve(new Blob(["wOF2"], { type: "font/woff2" })), ok: true })));

        const css = await embeddedFontCss(`"IBM Plex Sans Variable", sans-serif`, faces);

        expect(css).toMatch(/^@font-face\{font-family:"IBM Plex Sans Variable";font-style:normal;font-weight:100 700;src:url\(data:font\/woff2;base64,/u);

        vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false, status: 404 })));

        expect(await embeddedFontCss(`"IBM Plex Sans Variable", sans-serif`, faces)).toBe("");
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

    it("with captions: the title row above, the source line below, in the page's font", async () => {
        const svg = svgFixture();

        vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({ height: 300, width: 400 } as DOMRect);

        vi.stubGlobal("Image", class {
            onload: (() => void) | null = null;

            set src(_value: string) {
                queueMicrotask(() => this.onload?.());
            }
        });

        const context = { drawImage: vi.fn(), fillRect: vi.fn(), fillStyle: "", fillText: vi.fn(), font: "", globalAlpha: 1, scale: vi.fn(), textBaseline: "" };

        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);

        let size: Array<number> = [];

        vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback: BlobCallback) {
            size = [this.width, this.height];

            callback(new Blob(["png"]));
        });

        await exportFlowPng(svg, "x.png", { source: "Source: 10-K filed 2026-10-31", title: "AAPL · Income statement (as reported) · FY2026 Q4" });

        expect(size).toEqual([800, (PNG_TITLE_HEIGHT + 300 + PNG_SOURCE_HEIGHT) * 2]);

        expect(context.drawImage).toHaveBeenCalledWith(expect.anything(), 0, PNG_TITLE_HEIGHT, 400, 300);

        expect(context.fillText.mock.calls.map(call => call[0])).toEqual(["AAPL · Income statement (as reported) · FY2026 Q4", "Source: 10-K filed 2026-10-31"]);
    });
});
