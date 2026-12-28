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
    it.each([ME_PAYG, ME_FREE, ME_PRO])("does not suggest an upgrade for ordinary reads or search on $plan", (me) => {
        for (const id of ["listFilings", "listSegmentsDetailed", "getTranscript", "searchInvestorDocuments", "screenCompanies"] as const) {
            expect(tierLabel(id)).toBeNull();

            expect(badgeFor(me, id).container).toBeEmptyDOMElement();
        }
    });

    it("a FREE key sees paid product badges for webhooks, and no Enterprise badge for bulk", () => {
        badgeFor(ME_FREE, "listDatasets");

        expect(screen.queryByText("ENTERPRISE")).toBeNull();

        cleanup();

        badgeFor(ME_FREE, "listBulkFiles");

        expect(screen.queryByText("ENTERPRISE")).toBeNull();

        cleanup();

        badgeFor(ME_FREE, "listWebhooks");

        expect(screen.getByText("LITE")).toBeInTheDocument();

        cleanup();

        badgeFor(ME_FREE, "getLiveAudio");

        expect(screen.queryByText("LITE")).toBeNull();
    });

    it("a paid plan that reaches an operation shows no badge", () => {
        badgeFor(ME_PRO, "getLiveAudio");

        expect(screen.queryByText("PRO")).toBeNull();

        expect(screen.queryByText("Free trial")).toBeNull();
    });
});
