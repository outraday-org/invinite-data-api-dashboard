/**
 * `GET /v1/events/{event_id}/outline` before its release (backend tasks/1-call-outline task 4): the pinned spec does not name
 * it yet, so the path is added to the generated `paths` here. DELETE this file when the pin that holds `getEventOutline` is
 * adopted (`generate:api` then writes the same path into `schema.d.ts`, and two declarations of it do not compile).
 */
type OutlineSpeaker = { name: null | string; person_id: null | string; speaker_label: string };

/** The topics of the prepared remarks and the questions of the CURRENT transcript version; titles in our own wording. */
type EventOutline = {
    event: { cik: string; conference_date: null | string; event_id: string; symbol: null | string };
    /** null = no Q&A found or an untimed transcript. */
    qa_start_ms: null | number;
    questions: Array<{
        analyst: OutlineSpeaker & { firm: null | string };
        is_follow_up: boolean;
        /** `seq` of the same pair in `listQa`; can have gaps (a turn that only thanks is left out). */
        seq: number;
        start_ms: null | number;
        /** null = no title yet. */
        title: null | string;
        /** The turn of the question's first words, counted as a topic's; null = not known. */
        turn_index: null | number;
    }>;
    topics: Array<{
        seq: number;
        speaker: OutlineSpeaker & { title: null | string };
        start_ms: null | number;
        title: string;
        /** Zero-based position in the `turns` of `getTranscript` for the same version, raw and cleaned layer alike. */
        turn_index: number;
        /** Share of the turn's words before the topic (0 to 1); null = the exact place is unknown. */
        turn_position: null | number;
    }>;
    /** The version the outline belongs to (`version` of `getTranscript`). */
    transcript_version: number;
};

declare module "./schema" {
    interface paths {
        "/v1/events/{event_id}/outline": {
            get: {
                parameters: { path: { event_id: string } };
                responses: {
                    200: { content: { "application/json": EventOutline }; headers: Record<string, unknown> };
                    default: { content: { "application/problem+json": Record<string, unknown> }; headers: Record<string, unknown> };
                };
            };
        };
    }
}

export {};
