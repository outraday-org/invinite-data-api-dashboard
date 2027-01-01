import type { TranscriptTurn } from "@/lib/earnings/transcript";

/** What of a Q&A pair says who answered, and when. */
export type AnswerOfPair = {
    answer: string;
    answer_end_ms: null | number;
    answer_start_ms: null | number;
    answers: ReadonlyArray<{ name: null | string; person_id: null | string }>;
};

/** One answerer's stretch of an answer; `answerIndex` = its place in `answers`. */
export type AnswerPart = { answerIndex: number; endMs: null | number; startMs: null | number; text: string };

/** This much of a turn's text finds it in the answer (its end may be cut: "Next question, please."). */
const NEEDLE_CHARS = 60;

const collapse = (text: string) => text.replaceAll(/\s+/g, " ").trim();

/**
 * An answer several executives gave, cut where the speaker changes. `answer` stays the only text shown: the
 * transcript's turns only say where to cut it, and only a listed answerer (the turn's person id, else its name) opens a
 * part (a stray speaker's words stay with the speaker before them). One part = the whole answer, when one person answered, the pair is untimed or the
 * turns are not (yet) there.
 */
export function answerParts(pair: AnswerOfPair, turns: ReadonlyArray<Pick<TranscriptTurn, "name" | "person_id" | "start_ms" | "text">>): Array<AnswerPart> {
    const { answer_end_ms: endMs, answer_start_ms: startMs, answers } = pair;

    const whole: AnswerPart = { answerIndex: 0, endMs, startMs, text: pair.answer };

    if (answers.length < 2 || startMs === null || endMs === null) return [whole];

    const text = collapse(pair.answer);

    /** Where each part starts in `text`. */
    const cuts: Array<{ answerIndex: number; at: number; startMs: number }> = [];

    let position = 0;

    for (const turn of turns) {
        if (turn.start_ms === null || turn.start_ms < startMs || turn.start_ms >= endMs) continue;

        const answerIndex = answers.findIndex(answer => (answer.person_id !== null && answer.person_id === turn.person_id) || (answer.name !== null && answer.name === turn.name));

        if (answerIndex === -1) continue;

        const needle = collapse(turn.text).slice(0, NEEDLE_CHARS);

        const at = needle === "" ? -1 : text.indexOf(needle, position);

        if (at === -1) continue;

        if (cuts.at(-1)?.answerIndex !== answerIndex) cuts.push({ answerIndex, at, startMs: turn.start_ms });

        position = at + needle.length;
    }

    // Words before the first cut would have no speaker: then the answer stays whole.
    if (cuts.length < 2 || cuts[0].at !== 0) return [whole];

    return cuts.map((cut, index) => {
        const next = cuts.at(index + 1);

        return { answerIndex: cut.answerIndex, endMs: next?.startMs ?? endMs, startMs: cut.startMs, text: text.slice(cut.at, next?.at).trim() };
    });
}
