import { describe, expect, it } from "vitest";

import { answerParts } from "./qa-answers";

const turn = (speaker_label: string, start_ms: null | number, text: string) => ({ speaker_label, start_ms, text });

// AAPL 2026-11-02, the gross margin question.
const pair = {
    answer: "Let me try. And I'll give John the mic. Memory pricing is unprecedented. Back to Kevin. Siri AI costs land in services. Thank you all.",
    answer_end_ms: 2000,
    answer_start_ms: 1000,
    answers: [{ speaker_label: "spk01" }, { speaker_label: "spk00" }],
};

const turns = [
    turn("spk06", 900, "Can you separate the parts?"),
    turn("spk01", 1000, "Let me try. And I'll give John the mic."),
    turn("spk00", 1300, "Memory pricing is unprecedented. Back to Kevin."),
    turn("spk01", 1600, "Siri AI costs land in services."),
    turn("spk07", 1900, "Thank you all."),
    turn("spk02", 2100, "Operator, next question, please."),
];

describe("answerParts", () => {
    it("cuts where the answerer changes, a stray label's words stay with the speaker before", () => {
        expect(answerParts(pair, turns)).toEqual([
            { endMs: 1300, speakerLabel: "spk01", startMs: 1000, text: "Let me try. And I'll give John the mic." },
            { endMs: 1600, speakerLabel: "spk00", startMs: 1300, text: "Memory pricing is unprecedented. Back to Kevin." },
            { endMs: 2000, speakerLabel: "spk01", startMs: 1600, text: "Siri AI costs land in services. Thank you all." },
        ]);
    });

    it("loses no word of the answer", () => {
        expect(answerParts(pair, turns).map(part => part.text).join(" ")).toBe(pair.answer);
    });

    it("stays whole for one answerer, an untimed pair, no turns, or turns of another text", () => {
        const whole = (of: (Omit<typeof pair, "answer_start_ms"> & { answer_start_ms: null }) | typeof pair) =>
            [{ endMs: 2000, speakerLabel: "spk01", startMs: of.answer_start_ms, text: pair.answer }];

        const single = { ...pair, answers: [{ speaker_label: "spk01" }] };

        const untimed = { ...pair, answer_start_ms: null };

        expect(answerParts(single, turns)).toEqual(whole(single));

        expect(answerParts(untimed, turns)).toEqual(whole(untimed));

        expect(answerParts(pair, [])).toEqual(whole(pair));

        expect(answerParts(pair, turns.map(each => ({ ...each, text: "something else" })))).toEqual(whole(pair));
    });
});
