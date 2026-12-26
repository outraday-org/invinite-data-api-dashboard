import type { V2TranscriptTextResponse } from "@/lib/api/types";

import { paragraphStartsOf } from "@/lib/earnings/paragraphs";
import { isRecord } from "@/lib/guards";

/**
 * The renderings of the Transcript tab: `speakers` / `cleaned` = the turns of `/transcript` (`layer` raw / cleaned),
 * `text` / `sections` = the blocks of `/transcript-text` (`split` none / sections).
 */
export type TranscriptFormat = "cleaned" | "sections" | "speakers" | "text";

/** One turn of `/transcript` (raw or cleaned layer); `start_ms` null = an untimed company-published transcript. */
export type TranscriptTurn = {
    name: null | string;
    /** Where the paragraphs of `text` after the first start (string indexes); absent = one paragraph. */
    paragraph_starts?: ReadonlyArray<number>;
    /** The person the API resolved the speaker to (the person page's id); null = unresolved. */
    person_id: null | string;
    role: null | string;
    /** Speaker attribution confidence (0–1); null on the cleaned layer / an untimed transcript; absent = not read. */
    speaker_confidence?: null | number;
    speaker_label: string;
    start_ms: null | number;
    text: string;
    title: null | string;
};

/** `split=sections`: the two blocks as text, plus where the Q&A starts (call ms; null = not found / untimed / live). */
export type TranscriptSections = {
    prepared_remarks: null | string;
    qa_start_ms: null | number;
    questions_and_answers: null | string;
};

/** What the page renders of a transcript answer. */
export type TranscriptView
    = | { kind: "empty" }
        | { kind: "sections"; sections: TranscriptSections }
        | { kind: "text"; text: string }
        | { kind: "turns"; turns: Array<TranscriptTurn> };

const stringOrNull = (value: unknown) => (typeof value === "string" ? value : null);

const numberOrNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function toTurn(value: unknown): null | TranscriptTurn {
    if (!isRecord(value) || typeof value.text !== "string") return null;

    const paragraphStarts = paragraphStartsOf(value.text, value.paragraph_offsets);

    return {
        name: stringOrNull(value.name),
        ...(paragraphStarts ? { paragraph_starts: paragraphStarts } : {}),
        person_id: stringOrNull(value.person_id),
        role: stringOrNull(value.role),
        speaker_confidence: numberOrNull(value.speaker_confidence),
        speaker_label: typeof value.speaker_label === "string" ? value.speaker_label : "",
        start_ms: numberOrNull(value.start_ms),
        text: value.text,
        title: stringOrNull(value.title),
    };
}

/**
 * Narrows transcript data for its `format` (turns for speakers / cleaned, a string for text, the sections object for
 * sections — `textAnswerData` builds the last two from `/transcript-text`); anything unreadable or blank → `empty`.
 * A turn's `start_ms` is read defensively: v2 types it as a number, yet a company-published transcript has none.
 */
export function toTranscriptView(format: TranscriptFormat, data: unknown): TranscriptView {
    if (format === "text") {
        return typeof data === "string" && data.trim().length > 0 ? { kind: "text", text: data } : { kind: "empty" };
    }

    if (format === "sections") {
        if (!isRecord(data)) return { kind: "empty" };

        const sections = {
            prepared_remarks: stringOrNull(data.prepared_remarks),
            qa_start_ms: numberOrNull(data.qa_start_ms),
            questions_and_answers: stringOrNull(data.questions_and_answers),
        };

        return sections.prepared_remarks || sections.questions_and_answers
            ? { kind: "sections", sections }
            : { kind: "empty" };
    }

    if (!Array.isArray(data)) return { kind: "empty" };

    const turns = data.map(toTurn).filter((turn): turn is TranscriptTurn => turn !== null);

    return turns.length > 0 ? { kind: "turns", turns } : { kind: "empty" };
}

/**
 * Where a served turn (`turn_index` of the call outline counts in the answer's `turns`) stands among the shown ones, which leave
 * out what `toTranscriptView` cannot read; -1 = it is not shown.
 */
export function shownTurnIndex(served: ReadonlyArray<unknown>, turnIndex: number) {
    if (toTurn(served[turnIndex]) === null) return -1;

    return served.slice(0, turnIndex).filter(turn => toTurn(turn) !== null).length;
}

/** The speaker's name, else the raw label ("Speaker A"). */
export function speakerName(turn: Pick<TranscriptTurn, "name" | "speaker_label">) {
    if (turn.name) return turn.name;

    return turn.speaker_label ? `Speaker ${turn.speaker_label}` : "Unknown speaker";
}

/**
 * Plain text of what is on screen (the copy button): turns as `Name: text`, blank-line separated. A turn's paragraphs are not
 * broken here: a blank line inside a turn would read as the next one.
 */
export function transcriptPlainText(view: TranscriptView): string {
    switch (view.kind) {
        case "empty":
            return "";
        case "sections":
            return [
                view.sections.prepared_remarks ? `Prepared remarks\n\n${view.sections.prepared_remarks}` : null,
                view.sections.questions_and_answers ? `Q&A\n\n${view.sections.questions_and_answers}` : null,
            ].filter(Boolean).join("\n\n");
        case "text":
            return view.text;
        case "turns":
            return view.turns.map(turn => `${speakerName(turn)}: ${turn.text}`).join("\n\n");
    }
}

/**
 * Index of the first turn of the Q&A (the first timed turn starting at or after `qaStartMs`);
 * `-1` when there is no Q&A start or no such turn. The turns view draws its "Q&A" header there.
 */
export function qaStartTurnIndex(turns: ReadonlyArray<Pick<TranscriptTurn, "start_ms">>, qaStartMs: null | number) {
    if (qaStartMs === null) return -1;

    return turns.findIndex(turn => turn.start_ms !== null && turn.start_ms >= qaStartMs);
}

/**
 * Index of the turn that contains `ms`: the last start ≤ `ms` (starts in call order), else
 * the first turn; `-1` for no starts. "Search this call" scrolls there.
 */
export function turnIndexAt(starts: ReadonlyArray<number>, ms: number) {
    if (starts.length === 0) return -1;

    let found = 0;

    starts.forEach((start, index) => {
        if (start <= ms) found = index;
    });

    return found;
}

/**
 * The `toTranscriptView` data of a `/transcript-text` answer: `split=none` → the full text, `split=sections` → the
 * prepared remarks + Q&A blocks with where the Q&A starts.
 */
export function textAnswerData(answer: Pick<V2TranscriptTextResponse, "blocks" | "qa_start_ms">, format: "sections" | "text") {
    const textOf = (section: V2TranscriptTextResponse["blocks"][number]["section"]) =>
        answer.blocks.filter(block => block.section === section).map(block => block.text).join("\n\n") || null;

    if (format === "text") return answer.blocks.map(block => block.text).join("\n\n");

    return {
        prepared_remarks: textOf("prepared_remarks"),
        qa_start_ms: answer.qa_start_ms,
        questions_and_answers: textOf("questions_and_answers"),
    };
}
