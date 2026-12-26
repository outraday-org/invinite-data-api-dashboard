import * as React from "react";

import type { V2QaPair } from "@/lib/api/types";
import type { PlaybackSegment, TimedWord } from "@/lib/earnings/follow-along";
import type { AnswerPart } from "@/lib/earnings/qa-answers";
import type { TranscriptTurn } from "@/lib/earnings/transcript";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LoadMoreButton } from "@/components/ui/load-more-button";
import { Skeleton } from "@/components/ui/skeleton";
import { useV2Participants, useV2QaInfinite, useV2Transcript } from "@/lib/api/queries";
import { qaOutlineEntries } from "@/lib/earnings/call-outline";
import { buildCaptionWords, wordsBetween } from "@/lib/earnings/follow-along";
import { answerParts } from "@/lib/earnings/qa-answers";
import { speakerName, toTranscriptView } from "@/lib/earnings/transcript";
import { READING_COLUMN_CLASS } from "@/lib/layout";
import { FOLLOW_SCROLL_MARGIN_CLASS } from "@/lib/player/use-follow-scroll";
import { cn } from "@/lib/utils";

import type { CallTabProps } from "../call-tabs";
import type { TurnSpeaker } from "../transcript/turn-block";
import type { SpeakerImages } from "./transcript-turns";

import { useCallAudio } from "../audio-context";
import { MediaState, NO_TRANSCRIPT_TITLE, Notice } from "../media-state";
import { PlaybackTurnBlock, PlaybackTurns } from "../transcript/playback-turns";
import { OutlineLayout } from "./call-outline";
import { useSpeakerImages } from "./transcript-turns";

const QA_PAGE_LIMIT = 50;

type QaScores = NonNullable<V2QaPair["scores"]>;

/** 0.72 → "0.72"; null → "—". */
const scoreText = (value: null | number) => (value === null ? "—" : value.toFixed(2));

/** `deferred` → "deferred", `not_addressed` → "not addressed". */
const nonAnswerText = (kind: null | string) => (kind ? kind.replaceAll("_", " ") : null);

function Quotes({ quotes }: { quotes: ReadonlyArray<string> }) {
    if (quotes.length === 0) return <p className="text-muted-foreground">No quote given.</p>;

    return (
        <ul className="flex flex-col gap-1">
            {quotes.map(quote => <li className="border-l-2 pl-2 italic" key={quote}>{`“${quote}”`}</li>)}
        </ul>
    );
}

/**
 * A pair's descriptive scores (`include=scores`) as small badges; a click opens the evidence: the verbatim quotes
 * behind difficulty and evasiveness, the kind of non-answer, the scorer. Absent scores (`null`) render nothing.
 */
export function QaScoreBadges({ scores }: { scores: null | QaScores | undefined }) {
    if (!scores) return null;

    const nonAnswer = nonAnswerText(scores.evidence.non_answer);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={(
                    <Button
                        aria-label="Q&A scores and their evidence"
                        className="h-auto flex-wrap justify-start gap-1 self-start px-1 py-0.5"
                        size="sm"
                        type="button"
                        variant="ghost"
                    />
                )}
            >
                <Badge variant="outline">{`Difficulty ${scoreText(scores.difficulty)}`}</Badge>
                <Badge variant="outline">{`Evasiveness ${scoreText(scores.evasiveness)}`}</Badge>
                {scores.non_answer && <Badge variant="destructive">{nonAnswer ? `Non-answer · ${nonAnswer}` : "Non-answer"}</Badge>}
                {scores.question_tone !== null && <Badge variant="outline">{`Tone ${scores.question_tone > 0 ? "+" : ""}${scores.question_tone.toFixed(2)}`}</Badge>}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
                <div className="flex flex-col gap-3 p-2 text-xs">
                    <section className="flex flex-col gap-1">
                        <span className="font-medium">{`Difficulty ${scoreText(scores.difficulty)}`}</span>
                        <span className="text-muted-foreground">0 = softball, 1 = pointed, quantified, adversarial</span>
                        <Quotes quotes={scores.evidence.difficulty} />
                    </section>
                    <section className="flex flex-col gap-1">
                        <span className="font-medium">{`Evasiveness ${scoreText(scores.evasiveness)}`}</span>
                        <span className="text-muted-foreground">0 = direct, 1 = no substantive content</span>
                        <Quotes quotes={scores.evidence.evasiveness} />
                    </section>
                    <p>
                        {scores.non_answer ? `Non-answer${nonAnswer ? ` (${nonAnswer})` : ""}: evasiveness ≥ 0.7.` : "Answered."}
                        {` Analyst called on #${scores.analyst_casting_order} in the call's question order.`}
                    </p>
                    <p className="text-muted-foreground">{`Scored by ${scores.scored_by}`}</p>
                </div>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** The analyst asking (the raw `person_id` is kept for task 7's person link, never printed). */
function analystSpeaker(pair: V2QaPair, images: SpeakerImages): TurnSpeaker {
    const { analyst } = pair;

    return { detail: analyst.firm, imageUrl: images.get(analyst.speaker_label), label: analyst.speaker_label, name: analyst.name, personId: analyst.person_id, role: "analyst" };
}

/** The answering executives by speaker label. */
function answerSpeakers(pair: V2QaPair, images: SpeakerImages): Array<TurnSpeaker> {
    return pair.answers.map<TurnSpeaker>(answer => ({
        detail: answer.title,
        imageUrl: images.get(answer.speaker_label),
        label: answer.speaker_label,
        name: answer.name,
        personId: answer.person_id,
    }));
}

/** No answerer named: "Unknown speaker". */
const UNKNOWN_SPEAKER: TurnSpeaker = { label: "", name: null };

/** A pair on the page: its answer cut where the speaker changes, `index` = its question's place in `segments`. */
type QaBlock = { index: number; pair: V2QaPair; parts: Array<AnswerPart> };

/** Question = segment `index`, answer part `i` = `index + 1 + i` of the tab's `PlaybackTurns`. */
const QaCard = React.memo(function QaCard({
    block: { index, pair, parts },
    images,
    segments,
}: {
    block: QaBlock;
    images: SpeakerImages;
    segments: ReadonlyArray<PlaybackSegment>;
}) {
    const speakers = answerSpeakers(pair, images);

    // An answer that could not be cut names everybody in its one header.
    const together = parts.length === 1;

    return (
        // One pair per block, hairlines between them (no card per pair, ui-redesign task 10); a follow-up is indented
        // under the question before it.
        <article className={cn(FOLLOW_SCROLL_MARGIN_CLASS, "flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0", pair.is_follow_up && "ml-6 border-l-2 pl-3")} data-outline-anchor>
            {/* Our own short wording of the question (AI-generated); the question itself stands below it. */}
            {pair.question_title && <h3 className="font-medium">{pair.question_title}</h3>}
            <QaScoreBadges scores={pair.scores} />
            <PlaybackTurnBlock
                badge={<Badge variant="outline">{pair.is_follow_up ? "Follow-up" : "Question"}</Badge>}
                index={index}
                speaker={analystSpeaker(pair, images)}
                startMs={pair.question_start_ms}
                text={pair.question}
                words={segments[index]?.words ?? null}
            />
            <div className="flex flex-col gap-3 border-l pl-3">
                {parts.map((part, at) => (
                    <PlaybackTurnBlock
                        badge={at === 0 ? <Badge variant="secondary">Answer</Badge> : undefined}
                        coSpeakers={together ? speakers.slice(1) : undefined}
                        index={index + 1 + at}
                        // Parts of one answer: their order is stable, a speaker may return.
                        key={at}
                        speaker={speakers.find(speaker => speaker.label === part.speakerLabel) ?? UNKNOWN_SPEAKER}
                        startMs={part.startMs}
                        text={part.text}
                        words={segments[index + 1 + at]?.words ?? null}
                    />
                ))}
            </div>
        </article>
    );
});

/** The pairs with their answers cut by speaker (`answerParts`), each knowing its first segment. */
export function qaBlocks(pairs: ReadonlyArray<V2QaPair>, turns: ReadonlyArray<TranscriptTurn>): Array<QaBlock> {
    let index = 0;

    return pairs.map((pair) => {
        const block = { index, pair, parts: answerParts(pair, turns) };

        index += 1 + block.parts.length;

        return block;
    });
}

/** Each question and answer part as a played segment, its words cut from the words transcript by its ms range. */
export function qaSegments(blocks: ReadonlyArray<QaBlock>, words: ReadonlyArray<TimedWord>): Array<PlaybackSegment> {
    const segment = (startMs: null | number, endMs: null | number) => ({ endMs, startMs, words: wordsBetween(words, startMs, endMs) });

    return blocks.flatMap(({ pair, parts }) => [
        segment(pair.question_start_ms, pair.question_end_ms),
        ...parts.map(part => segment(part.startMs, part.endMs)),
    ]);
}

/**
 * Q&A tab: each analyst question and its answer on `TurnBlock` (round images by speaker label, else initials), the
 * pair being heard highlighted word by word once a recording is loaded (the provider's words transcript, cut by
 * `question_start_ms` … `question_end_ms` / `answer_start_ms` … `answer_end_ms`; plain text before), and the pair's
 * scores (`include=scores`) as badges with their evidence. An answer given by several executives is one block per speaker:
 * the transcript's turns say where it changes (asked for only when a pair on the page has more than one answerer).
 * With question titles the questions stand beside the pairs as contents (`OutlineLayout`, the Transcript tab's).
 */
export function QaTab({ eventId }: CallTabProps) {
    const {
        data,
        error,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading,
    } = useV2QaInfinite({ eventId, limit: QA_PAGE_LIMIT });

    const participants = useV2Participants(eventId);

    const images = useSpeakerImages(participants.data);

    const { wordTurns } = useCallAudio();

    const words = React.useMemo(() => buildCaptionWords(wordTurns, speakerName), [wordTurns]);

    const pairs = React.useMemo<Array<V2QaPair>>(() => data?.pages.flatMap(page => page.data) ?? [], [data]);

    const cutsAnswers = wordTurns.length === 0 && pairs.some(pair => pair.answers.length > 1);

    const transcript = useV2Transcript({ eventId: cutsAnswers ? eventId : "" });

    const turns = React.useMemo<ReadonlyArray<TranscriptTurn>>(() => {
        if (wordTurns.length > 0) return wordTurns;

        const view = toTranscriptView("speakers", transcript.data?.turns);

        return view.kind === "turns" ? view.turns : [];
    }, [transcript.data, wordTurns]);

    const blocks = React.useMemo(() => qaBlocks(pairs, turns), [pairs, turns]);

    const segments = React.useMemo(() => qaSegments(blocks, words), [blocks, words]);

    const entries = React.useMemo(() => qaOutlineEntries(blocks), [blocks]);

    if (error) return <MediaState error={error} notFound={NO_TRANSCRIPT_TITLE} operationId="listQa" title="Failed to load Q&A" />;

    if (isLoading) return <Skeleton className="h-40 w-full" />;

    if (pairs.length === 0) return <Notice title="No Q&A pairs" />;

    return (
        <div className="flex flex-col gap-2">
            {/* The questions as contents: from the loaded pairs, so the list grows with "Load more". */}
            <OutlineLayout className={READING_COLUMN_CLASS} entries={entries} note={hasNextPage ? "More questions are not loaded yet." : undefined}>
                <PlaybackTurns className="flex flex-col gap-4" segments={segments}>
                    {blocks.map(block => <QaCard block={block} images={images} key={block.pair.seq} segments={segments} />)}
                </PlaybackTurns>
            </OutlineLayout>

            <LoadMoreButton
                hasNextPage={Boolean(hasNextPage)}
                isFetchingNextPage={isFetchingNextPage}
                onLoadMore={() => fetchNextPage()}
            />
        </div>
    );
}
