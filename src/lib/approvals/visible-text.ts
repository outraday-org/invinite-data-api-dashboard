import type { JsonValue } from "@/lib/api/types";

const HIDDEN = /(?!(?<=\p{Extended_Pictographic})\uFE0F)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/**
 * Text a person decides on: control, format and bidirectional characters (line and paragraph separators included) and
 * letters that draw nothing are written as `\uXXXX`, so a value an assistant chose cannot draw a second line, hide
 * itself or reorder the text. The style mark after an emoji stays. The same rule the Data API applies to the summary
 * and the effects of a change; the raw values are escaped here.
 */
export function visibleText(text: string): string {
    return text.replace(HIDDEN, letter =>
        Array.from({ length: letter.length }, (_, index) => `\\u${letter.charCodeAt(index).toString(16).padStart(4, "0")}`).join(""));
}

/**
 * A value exactly as it is sent, as indented JSON lines with every hidden character written out. JSON writes a line
 * break as `\n`, so every line here is one of the layout, never one a value drew.
 */
export const exactLines = (value: JsonValue): Array<string> => JSON.stringify(value, null, 2).split("\n").map(visibleText);

/** Whether a value or a name in it holds a character nobody would see, or one that reorders the text around it. Line breaks and tabs are ordinary text. */
export function hasHiddenText(value: JsonValue): boolean {
    if (typeof value === "string") return (value.match(HIDDEN) ?? []).some(letter => !"\n\r\t".includes(letter));

    if (Array.isArray(value)) return value.some(hasHiddenText);

    return value !== null && typeof value === "object" && Object.entries(value).some(entry => entry.some(hasHiddenText));
}
