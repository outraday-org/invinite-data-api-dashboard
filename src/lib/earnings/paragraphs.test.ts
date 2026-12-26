import { describe, expect, it } from "vitest";

import { timedWordsOf, toWordTurns } from "./follow-along";
import { paragraphStartsOf, paragraphTexts, paragraphWords } from "./paragraphs";
import { toTranscriptView, transcriptPlainText } from "./transcript";

describe("paragraphStartsOf", () => {
    it("turns code points into string indexes: a character outside the BMP counts once", () => {
        const text = "Up 📈 a lot. Next year.";

        const [start] = paragraphStartsOf(text, [[..."Up 📈 a lot. "].length])!;

        expect(text.slice(start)).toBe("Next year.");
    });

    it.each([
        ["absent", undefined],
        ["empty", []],
        ["no list", "4"],
        ["zero", [0, 4]],
        ["not ascending", [4, 4]],
        ["not whole", [2.5]],
        ["past the end", [4, 100]],
        ["the end itself", [9]],
        ["another type", [4, "6"]],
    ])("uses none when they do not fit the text (%s)", (_, offsets) => {
        expect(paragraphStartsOf("One. Two.", offsets)).toBeNull();
    });
});

describe("paragraphs of the cleaned text", () => {
    const TURN = { speaker_label: "A", text: "One. Two.\nThree." };

    it("cuts first and trims only what is shown; the copied text has no break inside a turn", () => {
        const view = toTranscriptView("cleaned", [{ ...TURN, paragraph_offsets: [5, 10] }]);

        const turn = view.kind === "turns" ? view.turns[0] : undefined;

        expect(turn?.text).toBe(TURN.text);

        expect(paragraphTexts(turn!.text, turn!.paragraph_starts!)).toEqual(["One.", "Two.", "Three."]);

        expect(transcriptPlainText(view)).toBe(`Speaker A: ${TURN.text}`);
    });
});

describe("paragraphs of the timed words", () => {
    const words = ["One.", " ", "Two", "goes.", "Three."].map((w, index) => ({ c: null, e: null, s: index * 1000, w }));

    const turnWith = (offsets: Array<number>) => toWordTurns([{ paragraph_offsets: offsets, speaker_label: "A", start_ms: 0, text: words.map(word => word.w).join(" "), words }])[0];

    it("marks the first spoken word at or after a start, over a blank word; counts through the turn", () => {
        // "One." + " " + " " (the blank word) + " " = 7 characters before "Two"; the start may also stand on the blank word.
        for (const start of [5, 7]) {
            const timed = timedWordsOf(turnWith([start, 17]), null)!;

            expect(timed.map(word => word.paragraphStart ?? false)).toEqual([false, true, false, true]);

            expect(paragraphWords(timed).map(({ from, words: own }) => [from, own.map(word => word.text).join(" ")])).toEqual([[0, "One."], [1, "Two goes."], [3, "Three."]]);
        }
    });

    it("sets no mark without paragraphs", () => {
        expect(timedWordsOf(turnWith([]), null)?.every(word => !("paragraphStart" in word))).toBe(true);
    });
});
