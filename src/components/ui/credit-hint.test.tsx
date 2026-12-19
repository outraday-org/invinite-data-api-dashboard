import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import type { V2Me } from "@/lib/api/types";

import { ME_FREE, ME_PAYG, ME_PRO } from "@/lib/account-fixtures";
import { useMe } from "@/lib/api/queries";

import { creditText, PlanBadge, tierLabel } from "./credit-hint";

vi.mock("@/lib/api/queries", () => ({ useMe: vi.fn() }));

afterEach(cleanup);

function badgeFor(me: V2Me, operationId: Parameters<typeof PlanBadge>[0]["operationId"]) {
    vi.mocked(useMe).mockReturnValue({ data: me } as ReturnType<typeof useMe>);

    return render(
        <QueryClientProvider client={new QueryClient()}>
            <PlanBadge operationId={operationId} />
        </QueryClientProvider>,
    );
}

describe("CreditHint", () => {
    it("distinguishes base estimate, zero, and missing cost", () => {
        expect(creditText("searchFilings", "request")).toMatch(/^[12] base credits? per request\. The actual charge may differ\.$/u);

        expect(creditText("getMe")).toBe("0 base credits per page");

        expect(creditText("healthGet")).toBeNull();
    });
});

describe("PlanBadge", () => {
    it("pay as you go ranks LITE: no badge on a LITE operation, PRO and STANDARD badge", () => {
        badgeFor(ME_PAYG, "listFilings");

        expect(screen.queryByText("LITE")).toBeNull();

        cleanup();

        badgeFor(ME_PAYG, "getTranscript");

        expect(screen.queryByText("PRO") !== null).toBe(tierLabel("getTranscript") === "PRO");

        cleanup();

        badgeFor(ME_PAYG, "listSegments");

        expect(screen.queryByText("STANDARD") !== null).toBe(tierLabel("listSegments") === "STANDARD");
    });

    it("a FREE key sees \"Free trial\" on an operation the trial reaches, never the paid plan", () => {
        expect(tierLabel("listFilings")).toBe("LITE");

        badgeFor(ME_FREE, "listFilings");

        expect(screen.getByText("Free trial")).toHaveAttribute("title", "Part of the Free trial; needs the LITE plan beyond it");

        expect(screen.queryByText("LITE")).toBeNull();

        cleanup();

        badgeFor(ME_FREE, "getTranscript");

        expect(screen.getByText("Free trial")).toBeInTheDocument();
    });

    it("a FREE key sees the paid plan on what the trial excludes: live audio, webhooks, ENTERPRISE", () => {
        badgeFor(ME_FREE, "listDatasets");

        expect(screen.getByText("ENTERPRISE")).toBeInTheDocument();

        cleanup();

        badgeFor(ME_FREE, "listWebhooks");

        expect(screen.getByText("LITE")).toBeInTheDocument();

        cleanup();

        badgeFor(ME_FREE, "getLiveAudio");

        const liveTier = tierLabel("getLiveAudio");

        expect(screen.getByText(liveTier === "PRO" ? "PRO" : "Free trial")).toBeInTheDocument();
    });

    it("a paid plan that reaches an operation shows no badge", () => {
        badgeFor(ME_PRO, "getLiveAudio");

        expect(screen.queryByText("PRO")).toBeNull();

        expect(screen.queryByText("Free trial")).toBeNull();
    });
});
