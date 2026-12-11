/**
 * "Save as PNG" of the Flow view: the drawn SVG with every colour and font inlined (its `var(--…)` tokens resolved by
 * the browser through `getComputedStyle`, so the image keeps the shown theme), on a 2× canvas over the theme's
 * background, saved through `saveBlob`.
 */
import type { StatementType } from "@/lib/api/types";

import { saveBlob } from "@/lib/download";

import type { FlowBasis } from "./types";

/** The style properties the image needs; everything else of the page's CSS stays behind. */
export const INLINED_PROPERTIES = [
    "fill",
    "fill-opacity",
    "stroke",
    "stroke-opacity",
    "stroke-width",
    "opacity",
    "font-family",
    "font-size",
    "font-weight",
    "text-anchor",
    "dominant-baseline",
] as const;

/** `AAPL-balance-sheet-as-reported-FY2026Q4.png`; an annual period has no quarter. */
export function flowPngFileName({ basis, fiscalQuarter, fiscalYear, period, statement, ticker }: {
    basis: FlowBasis;
    fiscalQuarter: null | number | undefined;
    fiscalYear: number;
    period: string;
    statement: StatementType;
    ticker: string;
}) {
    const quarter = period !== "annual" && fiscalQuarter ? `Q${fiscalQuarter}` : "";

    return `${ticker}-${statement}-${basis}-FY${fiscalYear}${quarter}.png`;
}

/** A clone of the SVG whose elements carry their computed colours and fonts inline (no class or variable left to resolve). */
export function inlineSvgStyles(source: SVGSVGElement): SVGSVGElement {
    const clone = source.cloneNode(true) as SVGSVGElement;

    const originals = [source, ...source.querySelectorAll("*")];

    const copies = [clone, ...clone.querySelectorAll("*")];

    originals.forEach((element, index) => {
        const copy = copies[index] as SVGElement | undefined;

        if (!copy) return;

        const computed = getComputedStyle(element);

        const declarations = INLINED_PROPERTIES
            .map(property => [property, computed.getPropertyValue(property).trim()] as const)
            .filter(([, value]) => value !== "" && !value.startsWith("var("))
            .map(([property, value]) => `${property}:${value}`);

        copy.removeAttribute("class");

        // A presentation attribute or style naming a CSS variable would draw black outside the page.
        for (const attribute of [...copy.attributes]) {
            if (attribute.value.includes("var(")) copy.removeAttribute(attribute.name);
        }

        if (declarations.length > 0) copy.setAttribute("style", declarations.join(";"));
        else copy.removeAttribute("style");
    });

    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");

    return clone;
}

/** The page's background colour (the theme's), for the image's backdrop. */
function themeBackground(): string {
    const color = getComputedStyle(document.body).backgroundColor;

    return color && color !== "rgba(0, 0, 0, 0)" && color !== "transparent" ? color : "#ffffff";
}

function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = () => resolve(image);

        image.onerror = () => reject(new Error("The diagram could not be drawn as an image."));

        image.src = url;
    });
}

/** Draws the SVG at twice its size over the theme background and saves it as `filename`. */
export async function exportFlowPng(svg: SVGSVGElement, filename: string, scale = 2): Promise<void> {
    const { height, width } = svg.getBoundingClientRect();

    const clone = inlineSvgStyles(svg);

    clone.setAttribute("width", String(width));

    clone.setAttribute("height", String(height));

    const markup = new XMLSerializer().serializeToString(clone);

    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);

    const canvas = document.createElement("canvas");

    canvas.width = Math.ceil(width * scale);

    canvas.height = Math.ceil(height * scale);

    const context = canvas.getContext("2d");

    if (!context) throw new Error("This browser cannot draw the image.");

    context.fillStyle = themeBackground();

    context.fillRect(0, 0, canvas.width, canvas.height);

    context.scale(scale, scale);

    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));

    if (!blob) throw new Error("The image could not be encoded.");

    saveBlob(blob, filename);
}
