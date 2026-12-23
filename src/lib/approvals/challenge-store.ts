import { create } from "zustand";

/**
 * The one-time code of an approval link (`/approve/<preview id>#<code>`), in this tab's memory only: no storage, no
 * query, no log. It lives outside React, so the key gate can take the page away and bring it back without losing it. A
 * reload loses it, on purpose: the link has to be opened again.
 */
export const useApprovalChallengeStore = create<{ byPreview: Readonly<Record<string, string>> }>()(() => ({ byPreview: {} }));

/** Drops a code that decides nothing any more. */
export function forgetApprovalChallenge(previewId: string) {
    useApprovalChallengeStore.setState(({ byPreview }) => ({ byPreview: Object.fromEntries(Object.entries(byPreview).filter(([id]) => id !== previewId)) }));
}

/** Routes match case-insensitively, the id does not. */
const APPROVAL_PATH = /^\/approve\/([^/]+)\/?$/i;

/** Moves the code out of the address bar (and this history entry) into the store. */
function takeApprovalChallenge() {
    const { hash, pathname, search } = window.location;

    const previewId = APPROVAL_PATH.exec(pathname)?.[1];

    const code = hash.slice(1);

    // A fragment that names an element of the page is a jump link ("Skip to content"), not a code.
    if (!previewId || !code || document.getElementById(code)) return;

    window.history.replaceState(window.history.state, "", `${pathname}${search}`);

    useApprovalChallengeStore.setState(({ byPreview }) => ({ byPreview: { ...byPreview, [previewId]: code } }));
}

/**
 * Takes the code now and whenever the link is opened again in this tab (only the fragment changes then: no reload).
 * Runs BEFORE the router is created: the router reads the address at once, keeps it in its state and may use it as a
 * scroll key in session storage, and its own `popstate` listener comes after this one.
 */
export function watchApprovalLink() {
    takeApprovalChallenge();

    window.addEventListener("popstate", takeApprovalChallenge);
}
