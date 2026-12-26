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
 * Finds a spot in the rendered turns: the start of its turn; inside a turn with timed words the first word said from then on;
 * else (the cleaned text has no word times) the same share of the turn's text.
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

    return { element: turn.querySelector<HTMLElement>(":scope > p") ?? turn, share: position, turn };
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

    const atStart = anchor.element === turn;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    window.scrollBy({
        behavior: reduced ? "auto" : "smooth",
        top: Math.round(top - inset - (atStart ? 0 : (window.innerHeight - inset) * INSIDE_TURN_AT)),
    });

    focusPlace(turn);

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
