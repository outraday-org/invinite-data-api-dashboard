import { describe, expect, it } from "vitest";

import { answerParts } from "./qa-answers";

const turn = (name: string, start_ms: null | number, text: string) => ({ name, person_id: null, start_ms, text });

const answerer = (name: string) => ({ name, person_id: null });

// AAPL 2026-11-02, the gross margin question.
const pair = {
    answer: "Let me try. And I'll give John the mic. Memory pricing is unprecedented. Back to Kevin. Siri AI costs land in services. Thank you all.",
    answer_end_ms: 2000,
    answer_start_ms: 1000,
    answers: [answerer("spk01"), answerer("spk00")],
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
    it("cuts where the answerer changes, a stray speaker's words stay with the speaker before", () => {
        expect(answerParts(pair, turns)).toEqual([
            { answerIndex: 0, endMs: 1300, startMs: 1000, text: "Let me try. And I'll give John the mic." },
            { answerIndex: 1, endMs: 1600, startMs: 1300, text: "Memory pricing is unprecedented. Back to Kevin." },
            { answerIndex: 0, endMs: 2000, startMs: 1600, text: "Siri AI costs land in services. Thank you all." },
        ]);
    });

    it("matches an answerer by person id before the name", () => {
        const named = { ...pair, answers: [{ name: "K. Parekh", person_id: "p1" }, { name: "J. Ternus", person_id: "p2" }] };

        const byId = turns.map(each => ({ ...each, person_id: each.name === "spk01" ? "p1" : each.name === "spk00" ? "p2" : null }));

        expect(answerParts(named, byId).map(part => part.answerIndex)).toEqual([0, 1, 0]);
    });

    it("loses no word of the answer", () => {
        expect(answerParts(pair, turns).map(part => part.text).join(" ")).toBe(pair.answer);
    });

    it("stays whole for one answerer, an untimed pair, no turns, or turns of another text", () => {
        const whole = (of: (Omit<typeof pair, "answer_start_ms"> & { answer_start_ms: null }) | typeof pair) =>
            [{ answerIndex: 0, endMs: 2000, startMs: of.answer_start_ms, text: pair.answer }];

        const single = { ...pair, answers: [answerer("spk01")] };

        const untimed = { ...pair, answer_start_ms: null };

        expect(answerParts(single, turns)).toEqual(whole(single));

        expect(answerParts(untimed, turns)).toEqual(whole(untimed));

        expect(answerParts(pair, [])).toEqual(whole(pair));

        expect(answerParts(pair, turns.map(each => ({ ...each, text: "something else" })))).toEqual(whole(pair));
    });
});
