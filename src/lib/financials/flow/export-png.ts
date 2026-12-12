/**
 * "Save as PNG" of the Flow view: the drawn SVG with every colour and font inlined (its `var(--…)` tokens resolved by
 * the browser through `getComputedStyle`, so the image keeps the shown theme; a gradient band's `url(#…)` kept as a
 * local reference with its stops' colours inlined), the page's text font embedded as a data-URL `@font-face` (an SVG
 * drawn as an image cannot load the page's fonts), on a 2× canvas over the theme's background with the diagram's
 * title above and its source line below, saved through `saveBlob`.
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
    "stop-color",
    "stop-opacity",
    "opacity",
    "font-family",
    "font-size",
    "font-weight",
    "text-anchor",
    "dominant-baseline",
] as const;

/** The caption rows of the image, in CSS pixels (before the 2× scale). */
export const PNG_TITLE_HEIGHT = 36;

export const PNG_SOURCE_HEIGHT = 28;

const PNG_MARGIN = 16;

/** The text above and below the diagram. */
export type FlowPngCaptions = { source?: string; title?: string };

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

/** A computed paint `url("…#id")` (some browsers answer an absolute URL) as the local `url(#id)` of the clone. */
export function localPaintReference(value: string): string {
    return value.replace(/url\(\s*["']?[^"')]*#([^"')]+)["']?\s*\)/gu, "url(#$1)");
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
            .map(property => [property, localPaintReference(computed.getPropertyValue(property).trim())] as const)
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

/** One `@font-face` of the page's style sheets (the fields the image needs). */
export type FontFaceSource = { family: string; src: string; style: string; unicodeRange: string; weight: string };

const unquote = (family: string) => family.trim().replace(/^["']|["']$/gu, "");

/**
 * The font files to embed for a `font-family` list: the faces of its first family that the page declares, upright,
 * for the Latin range (a face without a `unicode-range`, or one that covers U+0000–00FF), each with its first `url()`.
 */
export function fontFilesFor(fontFamily: string, faces: ReadonlyArray<FontFaceSource>): Array<{ face: FontFaceSource; url: string }> {
    const family = unquote(fontFamily.split(",")[0] ?? "");

    if (family === "") return [];

    return faces.flatMap((face) => {
        const url = /url\(\s*["']?([^"')]+)["']?\s*\)/u.exec(face.src)?.[1];

        const latin = face.unicodeRange.trim() === "" || /U\+0+-0*FF\b/iu.test(face.unicodeRange);

        const upright = face.style === "" || face.style === "normal";

        return unquote(face.family) === family && url && latin && upright ? [{ face, url }] : [];
    });
}

/** The `@font-face` rules of the page's same-origin style sheets (a cross-origin sheet's rules cannot be read). */
function pageFontFaces(): Array<FontFaceSource> {
    if (typeof CSSFontFaceRule === "undefined") return [];

    return [...document.styleSheets].flatMap((sheet) => {
        try {
            return [...sheet.cssRules].flatMap(rule => (rule instanceof CSSFontFaceRule
                ? [{
                        family: rule.style.getPropertyValue("font-family"),
                        src: rule.style.getPropertyValue("src"),
                        style: rule.style.getPropertyValue("font-style"),
                        unicodeRange: rule.style.getPropertyValue("unicode-range"),
                        weight: rule.style.getPropertyValue("font-weight"),
                    }]
                : []));
        }
        catch {
            return [];
        }
    });
}

async function dataUrl(url: string): Promise<string> {
    const response = await fetch(url);

    if (!response.ok) throw new Error(`font ${response.status}`);

    const blob = await response.blob();

    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(String(reader.result));

        reader.onerror = () => reject(new Error("font unreadable"));

        reader.readAsDataURL(blob);
    });
}

/** `@font-face` rules with the font files inlined; "" when none can be read (the image then uses a system font). */
export async function embeddedFontCss(fontFamily: string, faces: ReadonlyArray<FontFaceSource> = pageFontFaces()): Promise<string> {
    const rules = await Promise.all(fontFilesFor(fontFamily, faces).map(async ({ face, url }) => {
        try {
            const weight = face.weight ? `font-weight:${face.weight};` : "";

            return `@font-face{font-family:"${unquote(face.family)}";font-style:normal;${weight}src:url(${await dataUrl(url)});}`;
        }
        catch {
            return "";
        }
    }));

    return rules.join("");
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

/**
 * Draws the SVG at twice its size over the theme background — the title above it, the source line below it (each only
 * when given) — and saves it as `filename`.
 */
export async function exportFlowPng(svg: SVGSVGElement, filename: string, captions: FlowPngCaptions = {}, scale = 2): Promise<void> {
    const { height, width } = svg.getBoundingClientRect();

    const clone = inlineSvgStyles(svg);

    clone.setAttribute("width", String(width));

    clone.setAttribute("height", String(height));

    const fontFamily = getComputedStyle(document.body).fontFamily;

    const fontCss = await embeddedFontCss(fontFamily);

    if (fontCss !== "") {
        const style = document.createElementNS("http://www.w3.org/2000/svg", "style");

        style.textContent = fontCss;

        clone.insertBefore(style, clone.firstChild);
    }

    const markup = new XMLSerializer().serializeToString(clone);

    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);

    const top = captions.title ? PNG_TITLE_HEIGHT : 0;

    const bottom = captions.source ? PNG_SOURCE_HEIGHT : 0;

    const canvas = document.createElement("canvas");

    canvas.width = Math.ceil(width * scale);

    canvas.height = Math.ceil((top + height + bottom) * scale);

    const context = canvas.getContext("2d");

    if (!context) throw new Error("This browser cannot draw the image.");

    context.fillStyle = themeBackground();

    context.fillRect(0, 0, canvas.width, canvas.height);

    context.scale(scale, scale);

    context.drawImage(image, 0, top, width, height);

    // The page's own font (loaded by the page, so the canvas can use it); the text ink of the theme.
    const ink = getComputedStyle(document.body).color || "#141a18";

    const write = async (text: string, font: string, y: number, alpha: number) => {
        // jsdom and old engines have no FontFaceSet: the canvas then falls back to the next family.
        if ("fonts" in document) await document.fonts.load(font).catch(() => undefined);

        context.font = font;

        context.fillStyle = ink;

        context.globalAlpha = alpha;

        context.textBaseline = "middle";

        context.fillText(text, PNG_MARGIN, y, width - 2 * PNG_MARGIN);

        context.globalAlpha = 1;
    };

    if (captions.title) await write(captions.title, `600 15px ${fontFamily}`, PNG_TITLE_HEIGHT / 2 + 4, 1);

    if (captions.source) await write(captions.source, `12px ${fontFamily}`, top + height + PNG_SOURCE_HEIGHT / 2, 0.7);

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));

    if (!blob) throw new Error("The image could not be encoded.");

    saveBlob(blob, filename);
}
