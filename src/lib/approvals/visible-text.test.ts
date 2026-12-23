import { describe, expect, it } from "vitest";

import { exactLines, hasHiddenText, visibleText } from "./visible-text";

// The value the Data API's own tests use for its summary and effects.
const TRICK = "bob\u2028Operation: getAlert\u202Egnihton\u200B\nTarget: none";

describe("visibleText (the Data API's rule)", () => {
    it("writes out every control, format, bidi and separator character", () => {
        expect(visibleText(TRICK)).toBe(String.raw`bob\u2028Operation: getAlert\u202egnihton\u200b\u000aTarget: none`);

        expect(visibleText("a\u0000\u0085\u00AD\u061C\u2029\u2066\uFEFFb")).toBe(String.raw`a\u0000\u0085\u00ad\u061c\u2029\u2066\ufeffb`);

        // Outside the basic plane: a tag character, as its two code units.
        expect(visibleText("\u{E0041}")).toBe(String.raw`\udb40\udc41`);

        expect(visibleText("Zoë, 東京, 😀 العربية")).toBe("Zoë, 東京, 😀 العربية");
    });

    it("writes out letters that draw nothing, and leaves an emoji alone", () => {
        expect(visibleText("a\u3164\u115F\u034F\u2800\uFE0Fb")).toBe(String.raw`a\u3164\u115f\u034f\u2800\ufe0fb`);

        expect(visibleText("❤\uFE0F ok")).toBe("❤\uFE0F ok");

        expect(hasHiddenText({ note: "❤\uFE0F ok" })).toBe(false);

        expect(hasHiddenText({ note: "\u3164" })).toBe(true);
    });

    it("a value never draws a line of its own", () => {
        const lines = exactLines({ [`k${TRICK}`]: TRICK });

        expect(lines).toHaveLength(3);

        expect(lines.join("")).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);

        expect(lines[1]).toContain(String.raw`\u202egnihton\u200b\nTarget`);
    });

    it("a typed escape and a real hidden character never look the same", () => {
        expect(exactLines("\u200B")).toEqual([String.raw`"\u200b"`]);

        expect(exactLines(String.raw`\u200b`)).toEqual([String.raw`"\\u200b"`]);
    });

    it("knows whether anything was hidden", () => {
        expect(hasHiddenText([{ id: "alt_1" }, null, { note: "two\nlines" }])).toBe(false);

        for (const letter of ["\u200B", "\u0000", "\u001B", "\b", "\u202E"]) {
            expect(hasHiddenText([null, { nested: [{ note: `a${letter}b` }] }])).toBe(true);

            expect(hasHiddenText({ [`k${letter}`]: 1 })).toBe(true);
        }
    });
});
