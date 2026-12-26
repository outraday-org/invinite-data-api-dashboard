import * as React from "react";
import { toast } from "sonner";

import type { V2EventOutlineResponse, V2TranscriptResponse } from "@/lib/api/types";
import type { TimedWord } from "@/lib/earnings/follow-along";
import type { TranscriptView } from "@/lib/earnings/transcript";

import { Skeleton } from "@/components/ui/skeleton";
import { ApiRequestError } from "@/lib/api/errors";
import { useV2EventOutline, useV2Participants, useV2Transcript, useV2TranscriptVersions } from "@/lib/api/queries";
import { callFileStem } from "@/lib/download";
import { expectsOutline, outlineEntries, outlineMayFollow } from "@/lib/earnings/call-outline";
import { timedWordsOfTurns, toWordTurns } from "@/lib/earnings/follow-along";
import { scrollToTurn } from "@/lib/earnings/scroll-to-turn";
import { toTranscriptView, transcriptPlainText } from "@/lib/earnings/transcript";
import { READING_COLUMN_CLASS } from "@/lib/layout";

import type { CallTabProps } from "../call-tabs";
import type { TranscriptDownloads } from "../transcript/transcript-toolbar";
import type { SpeakerImages } from "./transcript-turns";

import { useCallAudio } from "../audio-context";
import { MediaState, Notice } from "../media-state";
import { recordingFilename } from "../player/recording-player";
import { TranscriptToolbar } from "../transcript/transcript-toolbar";
import { OutlineLayout } from "./call-outline";
import { TranscriptTurns, useSpeakerImages } from "./transcript-turns";

function TranscriptBody({
    error,
    qaStartMs,
    speakerImages,
    view,
    words,
}: {
    error: Error | null;
    qaStartMs: null | number;
    speakerImages: SpeakerImages;
    view: null | TranscriptView;
    words: null | ReadonlyArray<Array<TimedWord> | null>;
}) {
    if (error) {
        return (
            <MediaState
                error={error}
                notFound="Transcript is not available"
                operationId="getTranscript"
                title="Failed to load the transcript"
            />
        );
    }

    if (!view) return <Skeleton className="h-40 w-full" />;

    if (view.kind === "empty") return <Notice title="Transcript is not available" />;

    return <TranscriptTurns qaStartMs={qaStartMs} speakerImages={speakerImages} view={view} words={words} />;
}

/** How long a transcript that is in waits for the outline's answer (it decides the text's width) before it is shown. */
const OUTLINE_WAIT_MS = 1500;

/** Whether `waiting` has lasted `ms`. */
function useWaitedOut(waiting: boolean, ms: number) {
    const [over, setOver] = React.useState(false);

    React.useEffect(() => {
        if (!waiting) return undefined;

        const timer = setTimeout(() => setOver(true), ms);

        return () => clearTimeout(timer);
    }, [ms, waiting]);

    return over;
}

/** The outline's entries placed in the text on screen; `[]` = no outline of this version (or no turns to go to). */
function useOutlineEntries(outline: null | V2EventOutlineResponse, transcript: null | V2TranscriptResponse, view: null | TranscriptView) {
    return React.useMemo(
        () => outline !== null && transcript !== null && outline.transcript_version === transcript.version && view?.kind === "turns"
            ? outlineEntries({ outline, served: transcript.turns, turns: view.turns })
            : [],
        [outline, transcript, view],
    );
}

/** The current cleaned transcript, with its speakers and Q&A boundary; raw turns remain available while cleaning is pending. Beside it the call's outline, when it has one. */
export function TranscriptTab({ event, eventId, onTranscriptJumpHandled, transcriptJump }: CallTabProps) {
    const versions = useV2TranscriptVersions(eventId);

    const cleaned = useV2Transcript({ eventId, layer: "cleaned" });

    // A missing cleaned layer must not hide an available transcript. Other API refusals remain visible.
    const useRaw = cleaned.error instanceof ApiRequestError && cleaned.error.status === 404 && cleaned.error.code === "not_found";

    const raw = useV2Transcript({ eventId: useRaw ? eventId : "", words: true });

    const transcript = useRaw ? raw : cleaned;

    const participants = useV2Participants(eventId);

    const speakerImages = useSpeakerImages(participants.data);

    const view = React.useMemo(() => transcript.data ? toTranscriptView("cleaned", transcript.data.turns) : null, [transcript.data]);

    // The cleaned layer has no word timings; preserve turn-level playback without inventing word timings.
    const words = React.useMemo(
        () => (useRaw && raw.data ? timedWordsOfTurns(toWordTurns(raw.data.turns)) : null),
        [raw.data, useRaw],
    );

    const shown = transcript.data ?? undefined;

    // Once per opening of the tab: a clock read in render would not be pure.
    const [mayFollow] = React.useState(() => outlineMayFollow(event, Date.now()));

    const outline = useV2EventOutline(eventId, { mayFollow });

    const entries = useOutlineEntries(outline.data, transcript.data, view);

    // The text of a call that should have an outline waits for the answer instead of moving when it comes. An older call's text
    // is shown at once: hardly any has one, and then the column joins it.
    const outlinePending = outline.isLoading && view?.kind === "turns" && expectsOutline(event);

    const waitedOut = useWaitedOut(outlinePending, OUTLINE_WAIT_MS);

    const holdText = outlinePending && !waitedOut;

    React.useEffect(() => {
        if (!transcriptJump) return;

        // Shared timestamp links locate the passage quietly; explicit passage jumps report a missing timing.
        const { fromLink } = transcriptJump;

        const notify = (message: string) => {
            if (!fromLink) toast.info(message);
        };

        if (transcript.error) {
            notify("The transcript could not be loaded to locate this passage");

            onTranscriptJumpHandled();

            return;
        }

        if (!shown || !view || holdText) return;

        if (view.kind !== "turns") {
            notify("This transcript has no turns to locate the passage in");

            onTranscriptJumpHandled();

            return;
        }

        onTranscriptJumpHandled();

        if (!view.turns.some(turn => turn.start_ms !== null)) {
            notify("This transcript has no timings — the passage cannot be located");

            return;
        }

        // The turns are rendered in this commit; the short poll only covers a slow paint.
        void scrollToTurn(transcriptJump.ms, 2000).then((found) => {
            if (!found) notify("The passage could not be found in the transcript");
        });
    }, [holdText, onTranscriptJumpHandled, shown, transcript.error, transcriptJump, view]);

    const shownVersion = transcript.data?.version ?? null;

    const listedEntry = versions.data?.data.find(version => version.version === shownVersion);

    const shownEntry = shown ? { ...shown, change_note: listedEntry?.change_note ?? null } : undefined;

    const { recording } = useCallAudio();

    const downloads: TranscriptDownloads = {
        audio: event.has_audio ? { download: recording ? { filename: recordingFilename(event, recording), url: recording.url } : null } : null,
        baseName: callFileStem(event, shownVersion === null ? "transcript" : `transcript-v${shownVersion}`),
        json: shown ?? null,
        pdf: shown?.pdf ?? null,
        text: view && view.kind !== "empty" ? transcriptPlainText(view) : null,
    };

    const copy = async () => {
        if (downloads.text === null) return;

        try {
            await navigator.clipboard.writeText(downloads.text);

            toast.success("Transcript copied");
        }
        catch {
            toast.error("Could not copy the transcript");
        }
    };

    const qaStartMs = transcript.data?.qa_start_ms ?? null;

    // A company-published transcript has no audio timings (v2 names no STT provider: its turns carry no start).
    const untimed = view?.kind === "turns" && view.turns.every(turn => turn.start_ms === null);

    return (
        <div className="flex flex-col gap-3">
            <TranscriptToolbar
                canCopy={downloads.text !== null}
                downloads={downloads}
                onCopy={() => void copy()}
                qaStartMs={qaStartMs}
                shownEntry={shownEntry}
            />

            {untimed && (
                <div className="text-muted-foreground">Company-published transcript (no audio timings)</div>
            )}

            <OutlineLayout className={READING_COLUMN_CLASS} entries={entries} pending={outlinePending}>
                <TranscriptBody error={transcript.error} qaStartMs={qaStartMs} speakerImages={speakerImages} view={holdText ? null : view} words={words} />
            </OutlineLayout>
        </div>
    );
}
