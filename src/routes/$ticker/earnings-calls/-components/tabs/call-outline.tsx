import { ChevronDown } from "lucide-react";
import * as React from "react";

import type { OutlineEntry } from "@/lib/earnings/call-outline";
import type { SpotAnchor } from "@/lib/earnings/scroll-to-turn";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { heardEntryIndex } from "@/lib/earnings/call-outline";
import { formatMs } from "@/lib/earnings/format";
import { anchorOf, anchorTop, pinnedHeight, scrollToAnchor } from "@/lib/earnings/scroll-to-turn";
import { usePlayer, usePlayerPosition } from "@/lib/player/player-context";
import { useReaderScroll } from "@/lib/player/use-follow-scroll";
import { cn } from "@/lib/utils";

import { useCallAudio } from "../audio-context";

/** The line of the visible text (from its top) that counts as being read. */
const READING_LINE_AT = 0.25;

const SECTION_TITLES: Record<OutlineEntry["section"], string> = { questions: "Q&A", remarks: "Prepared remarks" };

/**
 * The entry whose place was last scrolled past the reading line, -1 = none; idle while not `enabled`. The places are looked up in
 * the DOM once per `entries`, then only measured, at most once a frame.
 */
function useReadingEntry(entries: ReadonlyArray<OutlineEntry>, textRef: React.RefObject<HTMLElement | null>, enabled: boolean) {
    const [reading, setReading] = React.useState(-1);

    React.useEffect(() => {
        const text = textRef.current;

        if (!enabled || !text) return undefined;

        let anchors: Array<null | SpotAnchor> = [];

        let frame = 0;

        const measure = () => {
            frame = 0;

            if (!anchors.some(anchor => anchor?.turn.isConnected)) anchors = entries.map(({ spot }) => spot && anchorOf(text, spot));

            const turn = anchors.find(anchor => anchor !== null)?.turn;

            if (!turn) return;

            const inset = pinnedHeight(turn);

            const line = inset + (window.innerHeight - inset) * READING_LINE_AT;

            let found = -1;

            let foundTop = Number.NEGATIVE_INFINITY;

            anchors.forEach((anchor, index) => {
                const top = anchor === null ? Number.POSITIVE_INFINITY : anchorTop(anchor);

                if (top <= line && top >= foundTop) {
                    found = index;

                    foundTop = top;
                }
            });

            setReading(found);
        };

        const onScroll = () => {
            if (frame === 0) frame = requestAnimationFrame(measure);
        };

        measure();

        window.addEventListener("scroll", onScroll, { passive: true });

        window.addEventListener("resize", onScroll);

        return () => {
            cancelAnimationFrame(frame);

            window.removeEventListener("scroll", onScroll);

            window.removeEventListener("resize", onScroll);
        };
    }, [enabled, entries, textRef]);

    return reading;
}

function EntryRow({ entry, isCurrent, onChoose }: { entry: OutlineEntry; isCurrent: boolean; onChoose: (entry: OutlineEntry) => void }) {
    const { isFollowUp, spot, startMs, title, who } = entry;

    const className = cn("flex w-full gap-2 rounded-md px-2 py-1.5 text-left", isFollowUp && "pl-5", isCurrent && "bg-accent");

    const body = (
        <>
            {startMs !== null && <span className="text-muted-foreground w-9 shrink-0 text-right text-xs leading-5 tabular-nums">{formatMs(startMs)}</span>}
            <span className="flex min-w-0 flex-col">
                {isFollowUp && <span className="sr-only">Follow-up:</span>}
                <span className={cn("leading-5", isCurrent && "font-medium")}>{title}</span>
                {who && <span className="text-muted-foreground truncate text-xs" title={who}>{who}</span>}
            </span>
        </>
    );

    // A place the text does not show: the line stays, there is nothing to press.
    if (spot === null) return <div className={className}>{body}</div>;

    return (
        <button
            aria-current={isCurrent ? "true" : undefined}
            className={cn(className, "hover:bg-muted focus-visible:ring-ring/50 outline-none transition-colors focus-visible:ring-2", isCurrent && "hover:bg-accent")}
            onClick={() => onChoose(entry)}
            type="button"
        >
            {body}
        </button>
    );
}

/** Memoised: the panel around it renders on every frame while the audio plays, the list only when another entry is current. */
const EntryList = React.memo(function EntryList({ current, entries, onChoose }: { current: number; entries: ReadonlyArray<OutlineEntry>; onChoose: (entry: OutlineEntry) => void }) {
    const listRef = React.useRef<HTMLDivElement | null>(null);

    // The current entry stays in view inside the panel; the page is never moved for it.
    React.useEffect(() => {
        const list = listRef.current;

        const row = list?.querySelector("[aria-current]");

        if (!list || !row || list.scrollHeight <= list.clientHeight) return;

        const { bottom, top } = list.getBoundingClientRect();

        const rect = row.getBoundingClientRect();

        if (rect.top < top || rect.bottom > bottom) list.scrollTop += rect.top - top - (list.clientHeight - rect.height) / 2;
    }, [current]);

    return (
        <div className="flex max-h-[60dvh] min-h-0 flex-col gap-4 overflow-y-auto @4xl:max-h-none @4xl:overscroll-contain" data-own-scroll ref={listRef}>
            {(["remarks", "questions"] as const).map((section) => {
                const rows = entries.flatMap((entry, index) => (entry.section === section ? [{ entry, index }] : []));

                if (rows.length === 0) return null;

                return (
                    <section className="flex flex-col gap-1" key={section}>
                        <h4 className="px-2 text-xs font-medium">{SECTION_TITLES[section]}</h4>
                        <ol className="flex flex-col gap-0.5">
                            {rows.map(({ entry, index }) => (
                                <li key={entry.key}><EntryRow entry={entry} isCurrent={index === current} onChoose={onChoose} /></li>
                            ))}
                        </ol>
                    </section>
                );
            })}
        </div>
    );
});

/** The panel's frame: a sticky column where there is room (`@4xl` of the tab), else a block above the text, closed at first. */
function OutlineFrame({ children }: { children: React.ReactNode }) {
    const [open, setOpen] = React.useState(false);

    const listId = React.useId();

    return (
        <nav
            aria-label="Call outline"
            className={cn(
                "flex min-w-0 flex-col gap-2 border-b pb-2 text-sm",
                "@4xl:sticky @4xl:top-[calc(var(--app-topbar-height,0px)+var(--ticker-header-height,0px)+5.5rem)] @4xl:col-start-2 @4xl:row-start-1 @4xl:self-start",
                "@4xl:max-h-[calc(100dvh-var(--app-topbar-height,0px)-var(--ticker-header-height,0px)-6.5rem)] @4xl:border-b-0 @4xl:border-l @4xl:pb-0 @4xl:pl-4",
            )}
        >
            <div className="flex items-center justify-between gap-2">
                <Button aria-controls={listId} aria-expanded={open} className="-ml-2 @4xl:hidden" onClick={() => setOpen(!open)} size="sm" type="button" variant="ghost">
                    <ChevronDown className={cn("transition-transform", !open && "-rotate-90")} />
                    Contents
                </Button>
                <h3 className="hidden px-2 font-medium @4xl:block">Contents</h3>
                <span className="text-muted-foreground text-xs">AI-generated outline</span>
            </div>
            <div className={cn("min-h-0 flex-col @4xl:flex", open ? "flex" : "hidden")} id={listId}>{children}</div>
        </nav>
    );
}

/** The panel's place while the answer is slow: the text beside it is already in its final width. */
function CallOutlineSkeleton() {
    return (
        <OutlineFrame>
            <div aria-busy className="flex flex-col gap-3 px-2" data-testid="call-outline-skeleton">
                {Array.from({ length: 8 }, (_, index) => <Skeleton className="h-8 w-full" key={index} />)}
            </div>
        </OutlineFrame>
    );
}

/**
 * The call's table of contents (backend tasks/1-call-outline): the topics of the prepared remarks and the questions, AI-written
 * and labelled so once. A press scrolls the text to the place, also inside a long turn. With a recording already
 * loaded it plays from there, also when it was paused; it never loads one (that is billed). Follow goes off as after a scroll by hand.
 *
 * Current is the entry being heard while the audio plays, else the one pressed last, until the reader scrolls on, else the one being read.
 */
function CallOutline({ entries, note, textRef }: { entries: ReadonlyArray<OutlineEntry>; note?: string; textRef: React.RefObject<HTMLElement | null> }) {
    const { engine, setFollow } = usePlayer();

    const { playing, positionMs } = usePlayerPosition();

    const { loaded } = useCallAudio();

    const heard = playing ? heardEntryIndex(entries, positionMs) : -1;

    const reading = useReadingEntry(entries, textRef, heard === -1);

    const [chosen, setChosen] = React.useState<null | string>(null);

    useReaderScroll(chosen !== null, () => setChosen(null));

    // What was pressed before a stretch of playing says nothing about the place after it.
    if (heard !== -1 && chosen !== null) setChosen(null);

    const chosenIndex = chosen === null ? -1 : entries.findIndex(entry => entry.key === chosen);

    const choose = React.useCallback(({ key, spot, startMs }: OutlineEntry) => {
        const anchor = spot && textRef.current ? anchorOf(textRef.current, spot) : null;

        if (!anchor) return;

        setChosen(key);

        // Off before anything plays: Follow would centre the turn and pull the view off the landed words.
        if (loaded) setFollow(false);

        scrollToAnchor(anchor);

        if (loaded && startMs !== null) engine.seekMs(startMs);
    }, [engine, loaded, setFollow, textRef]);

    return (
        <OutlineFrame>
            <EntryList current={heard !== -1 ? heard : chosenIndex !== -1 ? chosenIndex : reading} entries={entries} onChoose={choose} />
            {note && <p className="text-muted-foreground shrink-0 px-2 pt-2 text-xs">{note}</p>}
        </OutlineFrame>
    );
}

/**
 * A tab's text with the outline to its right, or in a block above it where the tab is narrow (its own width decides). Without
 * `entries` (and none `pending`) the text stands alone, as wide as the tab.
 */
export function OutlineLayout({ children, className, entries, note, pending = false }: {
    children: React.ReactNode;
    /** Of the text. */
    className?: string;
    entries: ReadonlyArray<OutlineEntry>;
    /** A line under the list. */
    note?: string;
    /** The outline's answer is still out: its column is reserved. */
    pending?: boolean;
}) {
    const textRef = React.useRef<HTMLDivElement | null>(null);

    const hasColumn = pending || entries.length > 0;

    return (
        <div className={cn(hasColumn && "@container")}>
            <div className={cn(hasColumn && "grid gap-x-8 gap-y-3 @4xl:grid-cols-[minmax(0,1fr)_19rem]")}>
                {entries.length > 0 ? <CallOutline entries={entries} note={note} textRef={textRef} /> : pending && <CallOutlineSkeleton />}
                <div className={cn("min-w-0", className)} ref={textRef}>{children}</div>
            </div>
        </div>
    );
}
