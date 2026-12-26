import { describe, expect, it } from "vitest";

import type { V2EventOutlineResponse } from "@/lib/api/types";

import { expectsOutline, heardEntryIndex, outlineEntries, outlineMayFollow, qaOutlineEntries } from "./call-outline";

const turn = (speaker_label: string, start_ms: null | number, text: string) => ({ name: null, person_id: null, role: null, speaker_label, start_ms, text, title: null });

/** Remarks (A), the operator (O), an analyst's two questions (B) with the answer between them. */
const TURNS = [
    turn("A", 0, "Good afternoon. Services grew. Now margins."),
    turn("O", 100_000, "The first question comes from Bo Chan."),
    turn("B", 110_000, "Hi, thanks. What drives the sequential gross margin change in December?"),
    turn("A", 130_000, "Mostly memory prices."),
    turn("B", 150_000, "Great. And how large is the backlog in China this year?"),
];

const analyst = { firm: "Acme", name: "Bo Chan", person_id: null, speaker_label: "B" };

const OUTLINE: V2EventOutlineResponse = {
    event: { cik: "0000000001", conference_date: "2026-11-02T22:00:00.000Z", event_id: "e1", symbol: "AAA" },
    qa_start_ms: 100_000,
    questions: [
        { analyst, is_follow_up: false, seq: 2, start_ms: 110_000, title: "What drives the gross margin change?", turn_index: 2 },
        { analyst: { ...analyst, firm: null, name: null }, is_follow_up: true, seq: 5, start_ms: 150_000, title: null, turn_index: null },
    ],
    topics: [
        { seq: 1, speaker: { name: "Ann Lee", person_id: null, speaker_label: "A", title: "CEO" }, start_ms: 40_000, title: "Services growth", turn_index: 0, turn_position: 0.4 },
        { seq: 2, speaker: { name: "Ann Lee", person_id: null, speaker_label: "A", title: "CEO" }, start_ms: 60_000, title: "Margins", turn_index: 0, turn_position: null },
    ],
    transcript_version: 3,
};

const untimed = (outline: V2EventOutlineResponse): V2EventOutlineResponse => ({
    ...outline,
    questions: outline.questions.map(question => ({ ...question, start_ms: null })),
    topics: outline.topics.map(topic => ({ ...topic, start_ms: null })),
});

const UNTIMED_TURNS = TURNS.map(item => ({ ...item, start_ms: null }));

describe("outlineEntries", () => {
    it("lists topics, then questions, in call order with their places; a gap in seq and a missing title stay as they are", () => {
        const entries = outlineEntries({ outline: OUTLINE, served: TURNS, turns: TURNS });

        expect(entries.map(({ isFollowUp, title, who }) => ({ isFollowUp, title, who }))).toEqual([
            { isFollowUp: false, title: "Services growth", who: "Ann Lee" },
            { isFollowUp: false, title: "Margins", who: "Ann Lee" },
            { isFollowUp: false, title: "What drives the gross margin change?", who: "Bo Chan · Acme" },
            { isFollowUp: true, title: "Question 5", who: null },
        ]);

        expect(entries.map(entry => entry.spot)).toEqual([
            { ms: 40_000, position: 0.4, turnIndex: 0 },
            // The exact place is unknown: the start of its turn.
            { ms: 60_000, position: 0, turnIndex: 0 },
            { ms: 110_000, position: 0, turnIndex: 2 },
            { ms: 150_000, position: 0, turnIndex: 4 },
        ]);
    });

    it("counts turn_index in the served turns: an unreadable one is not shown", () => {
        const served = [{ speaker_label: "A" }, ...TURNS];

        const [first, second] = outlineEntries({
            outline: { ...OUTLINE, topics: [{ ...OUTLINE.topics[0], turn_index: 1 }, { ...OUTLINE.topics[1], turn_index: 0 }] },
            served,
            turns: TURNS,
        });

        expect(first.spot?.turnIndex).toBe(0);

        expect(second.spot).toBeNull();
    });

    it("a question that starts inside a turn lands that far into it", () => {
        const [entry] = outlineEntries({ outline: { ...OUTLINE, questions: [{ ...OUTLINE.questions[0], start_ms: 140_000, turn_index: 3 }], topics: [] }, served: TURNS, turns: TURNS });

        expect(entry.spot).toEqual({ ms: 140_000, position: 0.5, turnIndex: 3 });
    });

    it("the API's turn of a question comes first; without times it is its only place, and no time is made up", () => {
        const entries = outlineEntries({ outline: untimed(OUTLINE), served: UNTIMED_TURNS, turns: UNTIMED_TURNS });

        expect(entries.map(entry => entry.spot)).toEqual([
            { ms: null, position: 0.4, turnIndex: 0 },
            { ms: null, position: 0, turnIndex: 0 },
            { ms: null, position: 0, turnIndex: 2 },
            // No turn named: the entry stays, without a place.
            null,
        ]);

        expect(entries.every(entry => entry.startMs === null)).toBe(true);
    });
});

describe("qaOutlineEntries", () => {
    const block = (index: number, seq: number, question_title: null | string) => ({
        index,
        pair: {
            analyst, answer: "Yes.", answer_end_ms: null, answer_start_ms: null, answers: [], is_follow_up: seq > 1, question: "Well?", question_end_ms: null, question_start_ms: seq * 1000, question_title, seq,
        },
    });

    it("lists the titled questions, each at its block; a pair without a title (it may only thank) is left out", () => {
        expect(qaOutlineEntries([block(0, 1, null), block(2, 2, "Margins?"), block(5, 7, null)])).toEqual([
            { isFollowUp: true, key: "question-2", section: "questions", spot: { ms: 2000, position: 0, turnIndex: 2 }, startMs: 2000, title: "Margins?", who: "Bo Chan · Acme" },
        ]);
    });

    it("is empty for a call without any title", () => {
        expect(qaOutlineEntries([block(0, 1, null)])).toEqual([]);
    });
});

describe("when an outline is expected", () => {
    it("from the first day of outlines on", () => {
        expect(expectsOutline({ scheduled_at: "2026-12-25T21:00:00.000Z" })).toBe(false);

        expect(expectsOutline({ scheduled_at: "2026-12-26T13:00:00.000Z" })).toBe(true);
    });

    it("a missing one may follow within a day of the call", () => {
        const now = Date.parse("2027-01-28T12:00:00Z");

        expect(outlineMayFollow({ scheduled_at: "2027-01-27T22:00:00.000Z" }, now)).toBe(true);

        expect(outlineMayFollow({ scheduled_at: "2027-01-27T11:00:00.000Z" }, now)).toBe(false);
    });
});

describe("heardEntryIndex", () => {
    const entries = [{ startMs: 1000 }, { startMs: null }, { startMs: 5000 }];

    it("is the last entry said at or before the playhead", () => {
        expect(heardEntryIndex(entries, 0)).toBe(-1);

        expect(heardEntryIndex(entries, 4000)).toBe(0);

        expect(heardEntryIndex(entries, 4990)).toBe(2);
    });
});
