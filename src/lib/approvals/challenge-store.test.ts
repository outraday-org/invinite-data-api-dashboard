// @vitest-environment jsdom
import { createBrowserHistory } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getRouter } from "@/router";

import { forgetApprovalChallenge, useApprovalChallengeStore, watchApprovalLink } from "./challenge-store";

// The router of the app without its pages: only when it is created matters here.
vi.mock("@/routeTree.gen", async () => {
    const { createRootRoute } = await import("@tanstack/react-router");

    return { routeTree: createRootRoute() };
});

const CODE = "one-time-code-1";

const codes = () => useApprovalChallengeStore.getState().byPreview;

const stops: Array<() => void> = [];

/** Watches like the app does, and stops after the test. */
function watch() {
    const add = vi.spyOn(window, "addEventListener");

    watchApprovalLink();

    const [type, listener] = add.mock.calls[0] as [string, EventListener];

    add.mockRestore();

    stops.push(() => window.removeEventListener(type, listener));
}

beforeEach(() => {
    window.localStorage.clear();

    window.sessionStorage.clear();

    useApprovalChallengeStore.setState({ byPreview: {} });
});

afterEach(() => {
    for (const stop of stops.splice(0)) stop();

    window.history.replaceState(null, "", "/");
});

describe("the one-time code of an approval link", () => {
    it("moves from the address bar into memory, before a router can read it", () => {
        window.history.replaceState(null, "", `/approve/chg_1#${CODE}`);

        watch();

        expect(window.location.href).toMatch(/\/approve\/chg_1$/);

        expect(codes()).toEqual({ chg_1: CODE });

        const history = createBrowserHistory();

        expect(JSON.stringify([history.location, window.history.state, { ...window.localStorage }, { ...window.sessionStorage }])).not.toContain(CODE);

        history.destroy();
    });

    it("is gone from the address before the app creates its router", () => {
        window.history.replaceState(null, "", `/approve/chg_1#${CODE}`);

        const add = vi.spyOn(window, "addEventListener");

        const router = getRouter();

        for (const [type, listener] of add.mock.calls) stops.push(() => window.removeEventListener(type, listener as EventListener));

        add.mockRestore();

        expect(codes()).toEqual({ chg_1: CODE });

        expect(router.state.location.pathname).toBe("/approve/chg_1");

        expect(JSON.stringify([router.latestLocation, router.state.location, router.history.location, { ...window.sessionStorage }])).not.toContain(CODE);

        router.history.destroy();
    });

    it("is taken again when the link is opened in the same tab, ahead of the router's own listener", () => {
        window.history.replaceState(null, "", "/approve/chg_1");

        watch();

        const history = createBrowserHistory();

        const seen: Array<string> = [];

        const unsubscribe = history.subscribe(({ location }) => seen.push(location.href));

        // What a browser does for a link that differs in its fragment only: a new entry, then popstate.
        window.location.hash = CODE;

        window.dispatchEvent(new PopStateEvent("popstate", { state: null }));

        expect(codes()).toEqual({ chg_1: CODE });

        expect(window.location.hash).toBe("");

        expect(seen.join(" ")).not.toContain(CODE);

        unsubscribe();

        history.destroy();
    });

    it("leaves a jump link of the page and every other page alone", () => {
        const main = document.createElement("main");

        main.id = "content";

        document.body.append(main);

        window.history.replaceState(null, "", "/approve/chg_1#content");

        watch();

        expect(window.location.hash).toBe("#content");

        window.history.replaceState(null, "", "/account#section");

        window.dispatchEvent(new PopStateEvent("popstate"));

        expect(window.location.hash).toBe("#section");

        expect(codes()).toEqual({});

        main.remove();
    });

    it("is dropped once it decides nothing any more, the others stay", () => {
        useApprovalChallengeStore.setState({ byPreview: { chg_1: CODE, chg_2: "other" } });

        forgetApprovalChallenge("chg_1");

        expect(codes()).toEqual({ chg_2: "other" });
    });
});
