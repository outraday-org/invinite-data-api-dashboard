import type { TranscriptSpot } from "./call-outline";

import { turnIndexAt } from "./transcript";

const POLL_MS = 150;

const HIGHLIGHT_MS = 2000;

const HIGHLIGHT_CLASSES = ["ring-2", "ring-primary/40", "rounded-md"];

function flash(element: HTMLElement) {
    element.classList.add(...HIGHLIGHT_CLASSES);

    setTimeout(() => element.classList.remove(...HIGHLIGHT_CLASSES), HIGHLIGHT_MS);
}

/**
 * Scrolls the transcript turn containing `ms` into view and flashes it. The Transcript tab
 * renders its turns with `data-start-ms` after it mounts and loads, so this polls for them
 * (up to `timeoutMs`); returns false when no timed turn appeared (another format, untimed text).
 */
export function scrollToTurn(ms: number, timeoutMs = 10_000): Promise<boolean> {
    const startedAt = Date.now();

    return new Promise((resolve) => {
        const attempt = () => {
            const turns = [...document.querySelectorAll<HTMLElement>("[data-start-ms]")];

            if (turns.length === 0) {
                if (Date.now() - startedAt < timeoutMs) setTimeout(attempt, POLL_MS);
                else resolve(false);

                return;
            }

            const turn = turns[turnIndexAt(turns.map(element => Number(element.dataset.startMs)), ms)];

            turn.scrollIntoView({ behavior: "smooth", block: "center" });

            flash(turn);

            resolve(true);
        };

        attempt();
    });
}

/** A spot found in the rendered text: an element and how far down it the place is (0 to 1). */
export type SpotAnchor = { element: HTMLElement; share: number; turn: HTMLElement };

/**
 * How far (characters) the share of a turn's words may be from the start of the paragraph that is meant: the cleaned text drops
 * fillers and writes numbers as digits. Paragraphs are several times as long.
 */
const NEAR_PARAGRAPH_CHARS = 200;

/** The share of a turn's text as a place in its paragraphs: the start of one when it is near, else that far into the one it falls in. */
function paragraphAt(paragraphs: ReadonlyArray<HTMLElement>, position: number): { element: HTMLElement; share: number } {
    const lengths = paragraphs.map(element => element.textContent.length);

    const starts = lengths.map((_, index) => lengths.slice(0, index).reduce((sum, length) => sum + length, 0));

    const target = position * lengths.reduce((sum, length) => sum + length, 0);

    const nearest = starts.reduce((best, start, index) => (Math.abs(start - target) < Math.abs(starts[best] - target) ? index : best), 0);

    if (Math.abs(starts[nearest] - target) <= NEAR_PARAGRAPH_CHARS) return { element: paragraphs[nearest], share: 0 };

    const inside = starts.reduce((last, start, index) => (start <= target ? index : last), 0);

    return { element: paragraphs[inside], share: (target - starts[inside]) / Math.max(lengths[inside], 1) };
}

/**
 * Finds a spot in the rendered turns: the start of its turn; inside a turn with timed words the first word said from then on;
 * else (the cleaned text has no word times) the start of the paragraph that is meant, or the same share of the turn's text.
 */
export function anchorOf(container: HTMLElement, { ms, position, turnIndex }: TranscriptSpot): null | SpotAnchor {
    const turn = container.querySelector<HTMLElement>(`[data-follow-index="${turnIndex}"]`);

    if (!turn) return null;

    if (position === 0) {
        // A Q&A pair is reached at its own top: its title stands above the question's turn.
        const start = turn.closest<HTMLElement>("[data-outline-anchor]") ?? turn;

        return { element: start, share: 0, turn: start };
    }

    const word = ms === null ? undefined : [...turn.querySelectorAll<HTMLElement>("[data-ms]")].find(element => Number(element.dataset.ms) >= ms);

    if (word) return { element: word, share: 0, turn };

    const paragraphs = [...turn.querySelectorAll<HTMLElement>("[data-paragraph-index]")];

    if (paragraphs.length > 0) return { ...paragraphAt(paragraphs, position), turn };

    return { element: turn.querySelector<HTMLElement>("p") ?? turn, share: position, turn };
}

/** Where the anchor is in the window, px from its top. */
export function anchorTop({ element, share }: SpotAnchor) {
    const { height, top } = element.getBoundingClientRect();

    return top + share * height;
}

/** The height of the bars pinned over the text (`FOLLOW_SCROLL_MARGIN_CLASS`). */
export const pinnedHeight = (turn: HTMLElement) => Number.parseFloat(getComputedStyle(turn).scrollMarginTop) || 0;

/**
 * Where a place inside a turn is put: this far down the visible text. The place is a share of an edited text, so it can be
 * some lines off: the lines before it stay in view.
 */
const INSIDE_TURN_AT = 0.15;

/** The bar beside a place inside a turn, while it is pointed out. */
const MARK_CLASS = "bg-primary/60 pointer-events-none absolute -left-1 h-12 w-1 rounded-full";

/** Moves the keyboard to a place in the text (no scroll of its own): Tab goes on from there. It is no Tab stop itself. */
function focusPlace(element: HTMLElement) {
    element.tabIndex = -1;

    // The place is pointed out by `flash` / the mark, for everybody.
    element.style.outline = "none";

    element.focus({ preventScroll: true });
}

/** Scrolls the page so the spot is at the top of the visible text, points it out for a moment and moves the focus there. */
export function scrollToAnchor(anchor: SpotAnchor): void {
    const { share, turn } = anchor;

    const inset = pinnedHeight(turn);

    const top = anchorTop(anchor);

    // A turn's or a paragraph's own start is exact: nothing before it is needed.
    const atStart = share === 0 && (anchor.element === turn || anchor.element.dataset.paragraphIndex !== undefined);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    window.scrollBy({
        behavior: reduced ? "auto" : "smooth",
        top: Math.round(top - inset - (atStart ? 0 : (window.innerHeight - inset) * INSIDE_TURN_AT)),
    });

    focusPlace(anchor.element.dataset.paragraphIndex === undefined ? turn : anchor.element);

    if (share === 0) {
        flash(anchor.element);

        return;
    }

    const mark = document.createElement("span");

    mark.ariaHidden = "true";

    mark.className = MARK_CLASS;

    mark.style.top = `${top - turn.getBoundingClientRect().top}px`;

    turn.append(mark);

    setTimeout(() => mark.remove(), HIGHLIGHT_MS);
}
