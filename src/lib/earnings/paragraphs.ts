/**
 * The paragraphs of a long speaker turn (`paragraph_offsets` of a transcript turn, Data API 20.7.0): generated structure, the words are
 * the speaker's. The API counts Unicode code points, JavaScript UTF-16 units.
 */

/**
 * Where the paragraphs after the first one start, as indexes into the string; `null` = one paragraph. Offsets that are not whole,
 * ascending and inside the text belong to another text: then none of them is used.
 */
export function paragraphStartsOf(text: string, offsets: unknown): Array<number> | null {
    if (!Array.isArray(offsets) || offsets.length === 0) return null;

    const starts: Array<number> = [];

    let index = 0;

    let codePoint = 0;

    for (const offset of offsets as Array<unknown>) {
        if (typeof offset !== "number" || !Number.isInteger(offset) || offset <= codePoint) return null;

        while (codePoint < offset && index < text.length) {
            index += (text.codePointAt(index) ?? 0) > 0xFFFF ? 2 : 1;

            codePoint += 1;
        }

        if (index >= text.length) return null;

        starts.push(index);
    }

    return starts;
}

/** The paragraphs as shown: cut first, then trimmed (the text itself stays as served), blank ones left out. */
export function paragraphTexts(text: string, starts: ReadonlyArray<number>): Array<string> {
    return [0, ...starts].map((start, at) => text.slice(start, starts[at]).trim()).filter(paragraph => paragraph !== "");
}

/** Words cut before each one that starts a paragraph; `from` = the paragraph's first word, counted in the turn. */
export function paragraphWords<T extends { paragraphStart?: true }>(words: ReadonlyArray<T>): Array<{ from: number; words: Array<T> }> {
    const paragraphs: Array<{ from: number; words: Array<T> }> = [];

    words.forEach((word, index) => {
        const current = paragraphs.at(-1);

        if (current === undefined || word.paragraphStart) paragraphs.push({ from: index, words: [word] });
        else current.words.push(word);
    });

    return paragraphs;
}
