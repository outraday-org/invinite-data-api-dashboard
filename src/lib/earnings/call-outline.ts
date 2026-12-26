import type { V2EventOutlineResponse, V2QaPair } from "@/lib/api/types";
import type { TranscriptTurn } from "@/lib/earnings/transcript";

import { shownTurnIndex } from "@/lib/earnings/transcript";

/** A place in the transcript on screen. */
export type TranscriptSpot = {
    /** The moment it is said, call ms; null = the call has no times. */
    ms: null | number;
    /** Share of the turn's text before the place, 0 to 1. */
    position: number;
    /** Position among the shown turns (`data-follow-index`). */
    turnIndex: number;
};

/** One line of the outline panel. */
export type OutlineEntry = {
    isFollowUp: boolean;
    key: string;
    section: "questions" | "remarks";
    /** null = its place in the text is not known: shown, but nothing to jump to. */
    spot: null | TranscriptSpot;
    startMs: null | number;
    title: string;
    /** Who speaks: a topic's speaker, a question's analyst and firm. */
    who: null | string;
};

type PlacedTurn = Pick<TranscriptTurn, "speaker_label" | "start_ms">;

type Question = Pick<V2QaPair, "analyst" | "is_follow_up" | "seq">;

/** A question as both tabs list it: its title, else its number. */
function questionEntry({ analyst, is_follow_up: isFollowUp, seq }: Question, title: null | string | undefined, startMs: null | number, spot: null | TranscriptSpot): OutlineEntry {
    return {
        isFollowUp,
        key: `question-${seq}`,
        section: "questions",
        spot,
        startMs,
        title: title ?? `Question ${seq}`,
        who: [analyst.name, analyst.firm].filter(Boolean).join(" · ") || null,
    };
}

/** The shown turn a moment of the call is in: the speaker's own that starts then, else the last one begun; -1 = none. */
function turnAt(ms: number, speakerLabel: string, turns: ReadonlyArray<PlacedTurn>) {
    const own = turns.findIndex(turn => turn.start_ms === ms && turn.speaker_label === speakerLabel);

    return own === -1 ? turns.reduce((last, turn, index) => (turn.start_ms !== null && turn.start_ms <= ms ? index : last), -1) : own;
}

/** How far into a turn a moment is, by the clock; 0 = at its start, or not known. */
function shareOfTurn(ms: null | number, turnIndex: number, turns: ReadonlyArray<PlacedTurn>) {
    const startMs = turns[turnIndex].start_ms;

    const nextMs = turns.slice(turnIndex + 1).find(turn => turn.start_ms !== null)?.start_ms ?? null;

    return ms !== null && startMs !== null && nextMs !== null && ms > startMs && nextMs > ms ? (ms - startMs) / (nextMs - startMs) : 0;
}

/**
 * The outline as the panel of the Transcript tab lists it, each entry with its place in the text on screen. `served` = the
 * transcript answer's `turns` as they came (`turn_index` counts in them), `turns` = the readable ones that are shown. The caller has
 * checked that both are of one transcript version: a place holds for no other.
 */
export function outlineEntries({ outline, served, turns }: {
    outline: V2EventOutlineResponse;
    served: ReadonlyArray<unknown>;
    turns: ReadonlyArray<PlacedTurn>;
}): Array<OutlineEntry> {
    const topics = outline.topics.map((topic): OutlineEntry => {
        const turnIndex = shownTurnIndex(served, topic.turn_index);

        return {
            isFollowUp: false,
            key: `topic-${topic.seq}`,
            section: "remarks",
            spot: turnIndex === -1 ? null : { ms: topic.start_ms, position: topic.turn_position ?? 0, turnIndex },
            startMs: topic.start_ms,
            title: topic.title,
            who: topic.speaker.name,
        };
    });

    const questions = outline.questions.map((question) => {
        const { analyst, start_ms: ms, title, turn_index: servedIndex } = question;

        const named = servedIndex === null ? -1 : shownTurnIndex(served, servedIndex);

        const turnIndex = named === -1 && ms !== null ? turnAt(ms, analyst.speaker_label, turns) : named;

        return questionEntry(question, title, ms, turnIndex === -1 ? null : { ms, position: shareOfTurn(ms, turnIndex, turns), turnIndex });
    });

    return [...topics, ...questions];
}

/**
 * The questions as the panel of the Q&A tab lists them, from the pairs the tab has loaded (`index` = the question's block in it).
 * A pair without a title is left out: `listQa` does not tell a question not titled yet from a turn that only thanks.
 */
export function qaOutlineEntries(blocks: ReadonlyArray<{ index: number; pair: V2QaPair }>): Array<OutlineEntry> {
    return blocks.flatMap(({ index, pair }) => (pair.question_title
        ? [questionEntry(pair, pair.question_title, pair.question_start_ms, { ms: pair.question_start_ms, position: 0, turnIndex: index })]
        : []));
}

/** The first call day that gets an outline by itself; of the calls before it only a few have one. */
const OUTLINES_SINCE = "2026-12-26";

/** Whether a call is likely to have an outline, so that its text is worth holding back a moment for the answer. */
export const expectsOutline = (event: { scheduled_at: string }) => event.scheduled_at >= OUTLINES_SINCE;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a missing outline may still come: it is written after the call, once its transcript is final. */
export const outlineMayFollow = (event: { scheduled_at: string }, nowMs: number) => nowMs - Date.parse(event.scheduled_at) < DAY_MS;

/** The entry being heard: the last one said at or before the playhead (a seek may land a moment early); -1 = none. */
export function heardEntryIndex(entries: ReadonlyArray<Pick<OutlineEntry, "startMs">>, positionMs: number) {
    const SEEK_TOLERANCE_MS = 250;

    return entries.reduce((found, { startMs }, index) => {
        const best = found === -1 ? Number.NEGATIVE_INFINITY : entries[found].startMs ?? Number.NEGATIVE_INFINITY;

        return startMs !== null && startMs <= positionMs + SEEK_TOLERANCE_MS && startMs >= best ? index : found;
    }, -1);
}
