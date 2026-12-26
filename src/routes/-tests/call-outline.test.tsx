// @vitest-environment jsdom
import type * as React from "react";

import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { anchorOf } from "@/lib/earnings/scroll-to-turn";
import { useReaderScroll } from "@/lib/player/use-follow-scroll";
import { QaTab } from "@/routes/$ticker/earnings-calls/-components/tabs/qa-tab";
import { TranscriptTab } from "@/routes/$ticker/earnings-calls/-components/tabs/transcript-tab";

const mocks = vi.hoisted(() => ({
    hasNextPage: false,
    hookOptions: [] as Array<unknown>,
    loaded: false,
    outline: { data: null as unknown, isLoading: false },
    paused: true,
    playing: false,
    positionMs: 0,
    seekMs: vi.fn(),
    setFollow: vi.fn(),
    timed: true,
}));

vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a> }));

vi.mock("@/lib/player/player-context", () => {
    // One engine object per play state, as the provider's.
    const engines = { false: { paused: false, seekMs: mocks.seekMs, state: "recording" }, true: { paused: true, seekMs: mocks.seekMs, state: "recording" } };

    return {
        usePlayer: () => ({ canSeek: true, engine: engines[String(mocks.paused) as "false" | "true"], follow: true, setFollow: mocks.setFollow }),
        usePlayerPosition: () => ({ bufferedMs: 0, durationMs: null, playing: mocks.playing, positionMs: mocks.positionMs }),
    };
});

vi.mock("@/routes/$ticker/earnings-calls/-components/audio-context", () => ({
    useCallAudio: () => ({ loaded: mocks.loaded, recording: null, wordTurns: NO_TURNS }),
}));

const NO_TURNS = vi.hoisted(() => []);

const speaker = (speaker_label: string, name: string) => ({ name, person_id: null, role: null, speaker_label, title: null });

const TURNS = [
    { ...speaker("A", "Ann Lee"), start_ms: 0, text: "Good afternoon. Services grew. Now margins." },
    { ...speaker("B", "Bo Chan"), start_ms: 110_000, text: "What drives the sequential gross margin change in December?" },
];

const answers = vi.hoisted(() => new Map<string, unknown>());

vi.mock("@/lib/api/queries", () => ({
    useV2EventOutline: (_eventId: string, options: unknown) => {
        mocks.hookOptions.push(options);

        return mocks.outline;
    },
    useV2Participants: () => ({ data: null }),
    useV2QaInfinite: () => ({ data: answers.get("qa"), error: null, fetchNextPage: vi.fn(), hasNextPage: mocks.hasNextPage, isFetchingNextPage: false, isLoading: false }),
    useV2Transcript: ({ eventId }: { eventId: string }) => ({ data: eventId === "" ? null : answers.get("transcript"), error: null }),
    useV2TranscriptVersions: () => ({ data: { data: [] }, error: null }),
}));

const analyst = { firm: "Acme", name: "Bo Chan", person_id: null, speaker_label: "B" };

const PAIR = { analyst, answer: "Memory.", answer_end_ms: null, answer_start_ms: null, answers: [], is_follow_up: false, question: "What drives the sequential gross margin change in December?", question_end_ms: null, question_start_ms: null, scores: null, seq: 7 };

function outline(patch: Record<string, unknown> = {}) {
    const ms = (value: number) => (mocks.timed ? value : null);

    return {
        event: { cik: "1", conference_date: null, event_id: "e1", symbol: "AAA" },
        qa_start_ms: ms(110_000),
        questions: [{ analyst, is_follow_up: false, seq: 7, start_ms: ms(110_000), title: null, turn_index: 1 }],
        topics: [
            { seq: 1, speaker: speaker("A", "Ann Lee"), start_ms: ms(0), title: "Services growth", turn_index: 0, turn_position: 0 },
            { seq: 2, speaker: speaker("A", "Ann Lee"), start_ms: ms(60_000), title: "Margins", turn_index: 0, turn_position: 0.5 },
        ],
        transcript_version: 3,
        ...patch,
    };
}

function answerWith({ outlined = outline(), title = null }: { outlined?: unknown; title?: null | string } = {}) {
    mocks.outline = { data: outlined, isLoading: false };

    answers.set("transcript", {
        event: { event_id: "e1", symbol: "AAA" }, pdf: null, published_at: "2026-11-20T21:00:00Z", qa_start_ms: null,
        turns: TURNS.map(turn => ({ ...turn, start_ms: mocks.timed ? turn.start_ms : null })), version: 3, version_kind: "final", word_count: 100,
    });

    answers.set("qa", { pages: [{ data: [{ ...PAIR, question_title: title }] }] });
}

const PROPS = {
    event: { event_id: "e1", fiscal_quarter: 3, fiscal_year: 2027, has_audio: true, scheduled_at: "2027-01-27T22:00:00.000Z", symbol: "AAA" }, eventId: "e1", onSearchChange: vi.fn(), onTranscriptJumpHandled: vi.fn(), search: {}, transcriptJump: null,
} as unknown as React.ComponentProps<typeof TranscriptTab>;

const panel = () => screen.queryByRole("navigation", { name: "Call outline" });

const entry = (name: RegExp) => within(panel()!).getByRole("button", { name });

const scrollBy = vi.fn();

beforeEach(() => {
    Object.assign(mocks, { hasNextPage: false, loaded: false, paused: true, playing: false, positionMs: 0, timed: true });

    vi.clearAllMocks();

    window.scrollBy = scrollBy;

    Element.prototype.scrollIntoView = vi.fn();

    window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

describe("the call outline beside the transcript", () => {
    it("lists the topics and the questions with their times, labelled as AI-generated once; an untitled question is its number", () => {
        answerWith();

        render(<TranscriptTab {...PROPS} />);

        expect(within(panel()!).getAllByRole("listitem").map(item => item.textContent)).toEqual([
            "0:00Services growthAnn Lee",
            "1:00MarginsAnn Lee",
            "1:50Question 7Bo Chan · Acme",
        ]);

        expect(screen.getAllByText("AI-generated outline")).toHaveLength(1);
    });

    it("no outline (404) = the transcript alone, no message", () => {
        answerWith({ outlined: null });

        render(<TranscriptTab {...PROPS} />);

        expect(panel()).toBeNull();

        expect(screen.getByText(/Services grew/)).toBeInTheDocument();
    });

    it("an outline of another transcript version is not shown: its places are not this text's", () => {
        answerWith({ outlined: outline({ transcript_version: 2 }) });

        render(<TranscriptTab {...PROPS} />);

        expect(panel()).toBeNull();
    });

    it("the text waits for the answer, for a moment only; then the column is reserved beside it", () => {
        vi.useFakeTimers();

        answerWith();

        mocks.outline = { data: null, isLoading: true };

        render(<TranscriptTab {...PROPS} />);

        expect(screen.queryByText(/Services grew/)).toBeNull();

        act(() => {
            vi.advanceTimersByTime(1600);
        });

        expect(screen.getByText(/Services grew/)).toBeInTheDocument();

        expect(screen.getByTestId("call-outline-skeleton")).toBeInTheDocument();

        vi.useRealTimers();
    });

    it("the text of a call from before the first outlines is shown at once, alone; the column joins it if one comes", () => {
        answerWith();

        mocks.outline = { data: null, isLoading: true };

        const old = { ...PROPS, event: { ...PROPS.event, scheduled_at: "2026-11-02T22:00:00.000Z" } };

        const { rerender } = render(<TranscriptTab {...old} />);

        expect(screen.getByText(/Services grew/)).toBeInTheDocument();

        expect(screen.queryByTestId("call-outline-skeleton")).toBeNull();

        mocks.outline = { data: outline(), isLoading: false };

        rerender(<TranscriptTab {...old} />);

        expect(panel()).not.toBeNull();
    });

    it("asks again for a missing outline only on a call of the last day", () => {
        answerWith({ outlined: null });

        const at = (ms: number) => ({ ...PROPS, event: { ...PROPS.event, scheduled_at: new Date(Date.now() - ms).toISOString() } });

        mocks.hookOptions.length = 0;

        render(<TranscriptTab {...at(60 * 60 * 1000)} />);

        expect(mocks.hookOptions.at(-1)).toEqual({ mayFollow: true });

        cleanup();

        render(<TranscriptTab {...at(25 * 60 * 60 * 1000)} />);

        expect(mocks.hookOptions.at(-1)).toEqual({ mayFollow: false });
    });

    it("a press moves the focus to the turn, so the keyboard goes on from there", () => {
        answerWith();

        render(<TranscriptTab {...PROPS} />);

        fireEvent.click(entry(/Margins/));

        const turn = screen.getByText(/Services grew/).closest<HTMLElement>("[data-follow-index]")!;

        expect(document.activeElement).toBe(turn);

        expect(turn.tabIndex).toBe(-1);
    });

    it("a press scrolls to the place and marks the entry; without a loaded recording nothing is asked of the player", () => {
        answerWith();

        render(<TranscriptTab {...PROPS} />);

        fireEvent.click(entry(/Margins/));

        expect(scrollBy).toHaveBeenCalledTimes(1);

        expect(entry(/Margins/)).toHaveAttribute("aria-current", "true");

        expect(mocks.seekMs).not.toHaveBeenCalled();

        expect(mocks.setFollow).not.toHaveBeenCalled();
    });

    it.each([true, false])("with a loaded recording a press lands in the text, then plays from the entry (paused before: %s), Follow off", (paused) => {
        answerWith();

        Object.assign(mocks, { loaded: true, paused });

        render(<TranscriptTab {...PROPS} />);

        fireEvent.click(entry(/Margins/));

        // No `play: false`: a seek plays.
        expect(mocks.seekMs.mock.calls).toEqual([[60_000]]);

        expect(mocks.setFollow).toHaveBeenCalledWith(false);

        expect(scrollBy.mock.invocationCallOrder[0]).toBeLessThan(mocks.seekMs.mock.invocationCallOrder[0]);
    });

    it("while the audio plays the heard entry is the current one", () => {
        answerWith();

        Object.assign(mocks, { loaded: true, paused: false, playing: true, positionMs: 70_000 });

        render(<TranscriptTab {...PROPS} />);

        expect(entry(/Margins/)).toHaveAttribute("aria-current", "true");

        expect(within(panel()!).getAllByRole("button").filter(button => button.hasAttribute("aria-current"))).toHaveLength(1);
    });

    it("a call without times: topics and questions still lead to their turns, no time is shown and none is sought", () => {
        mocks.timed = false;

        mocks.loaded = true;

        answerWith();

        render(<TranscriptTab {...PROPS} />);

        fireEvent.click(entry(/Question 7/));

        expect(scrollBy).toHaveBeenCalledTimes(1);

        expect(mocks.seekMs).not.toHaveBeenCalled();

        expect(within(panel()!).queryByText(/\d:\d\d/)).toBeNull();
    });
});

describe("anchorOf", () => {
    const container = document.createElement("div");

    container.innerHTML = "<div data-follow-index=\"0\"><p>cleaned text</p></div>"
        + "<div data-follow-index=\"1\"><p><span data-ms=\"1000\">one</span><span data-ms=\"2000\">two</span></p></div>";

    it("is the turn's start, the word said then where the words are timed, else a share of the text", () => {
        expect(anchorOf(container, { ms: 1000, position: 0, turnIndex: 1 })?.element.dataset.followIndex).toBe("1");

        expect(anchorOf(container, { ms: 1500, position: 0.5, turnIndex: 1 })).toMatchObject({ element: { textContent: "two" }, share: 0 });

        expect(anchorOf(container, { ms: 1500, position: 0.4, turnIndex: 0 })).toMatchObject({ element: { tagName: "P" }, share: 0.4 });

        expect(anchorOf(container, { ms: null, position: 0.4, turnIndex: 9 })).toBeNull();
    });

    it("in a turn with paragraphs is the start of the near one, else that far into the one it falls in", () => {
        const turn = document.createElement("div");

        turn.innerHTML = `<div data-follow-index="0">${[1000, 1000, 2000].map((length, index) => `<p data-paragraph-index="${index}">${"x".repeat(length)}</p>`).join("")}</div>`;

        const at = (position: number) => {
            const anchor = anchorOf(turn, { ms: null, position, turnIndex: 0 });

            return [anchor?.element.dataset.paragraphIndex, anchor?.share];
        };

        // 2080 of 4000 characters: 80 past the third paragraph's start.
        expect(at(0.52)).toEqual(["2", 0]);

        expect(at(0.24)).toEqual(["1", 0]);

        expect(at(0.75)).toEqual(["2", 0.5]);
    });
});

describe("useReaderScroll", () => {
    it("a wheel over the outline's own scroll area is no scroll of the page, as long as the area scrolls", () => {
        const onScroll = vi.fn();

        const area = document.createElement("div");

        area.dataset.ownScroll = "";

        document.body.append(area);

        renderHook(() => useReaderScroll(true, onScroll));

        Object.defineProperty(area, "scrollHeight", { configurable: true, value: 500 });

        area.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));

        expect(onScroll).not.toHaveBeenCalled();

        Object.defineProperty(area, "scrollHeight", { configurable: true, value: 0 });

        area.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));

        expect(onScroll).toHaveBeenCalledTimes(1);

        area.remove();
    });
});

describe("question titles in the Q&A tab", () => {
    it("heads a pair with its title and keeps the question below it", () => {
        answerWith({ title: "What drives the margin change?" });

        render(<QaTab {...PROPS} />);

        expect(screen.getByRole("heading", { name: "What drives the margin change?" })).toBeInTheDocument();

        expect(screen.getByText(PAIR.question)).toBeInTheDocument();
    });

    it("a pair without a title has no heading", () => {
        answerWith();

        render(<QaTab {...PROPS} />);

        expect(screen.queryByRole("heading")).toBeNull();

        expect(panel()).toBeNull();

        expect(screen.queryByText(/AI-generated/)).toBeNull();
    });

    it("lists the loaded questions beside the pairs; a press goes to the pair's top and moves a loaded recording", () => {
        answerWith({ title: "What drives the margin change?" });

        const second = { ...PAIR, is_follow_up: true, question: "And next year?", question_start_ms: 50_000, question_title: "How does next year look?", seq: 9 };

        const thanks = { ...PAIR, question: "Great, thank you.", question_title: null, seq: 8 };

        answers.set("qa", { pages: [{ data: [{ ...PAIR, question_title: "What drives the margin change?" }, thanks] }, { data: [second] }] });

        Object.assign(mocks, { hasNextPage: true, loaded: true });

        render(<QaTab {...PROPS} />);

        expect(within(panel()!).getAllByRole("listitem").map(item => item.textContent)).toEqual([
            "What drives the margin change?Bo Chan · Acme",
            "0:50Follow-up:How does next year look?Bo Chan · Acme",
        ]);

        // Left out of the list, not of the text.
        expect(screen.getByText("Great, thank you.")).toBeInTheDocument();

        expect(within(panel()!).queryByText("Prepared remarks")).toBeNull();

        expect(within(panel()!).getByText("More questions are not loaded yet.")).toBeInTheDocument();

        fireEvent.click(entry(/next year/));

        expect(scrollBy).toHaveBeenCalledTimes(1);

        // The whole pair is pointed out, its title included.
        expect(screen.getByText("And next year?").closest("article")?.className).toContain("ring-2");

        expect(mocks.seekMs.mock.calls).toEqual([[50_000]]);

        expect(entry(/next year/)).toHaveAttribute("aria-current", "true");
    });
});
