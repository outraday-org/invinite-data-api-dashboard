// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChangeApproval } from "@/lib/api/types";

import { KeyGate } from "@/components/api-key/key-gate";
import { ApprovalPage } from "@/components/approvals/approval-page";
import { ME_PRO } from "@/lib/account-fixtures";
import { ApiRequestError } from "@/lib/api/errors";
import { getMe } from "@/lib/api/server-functions";
import { approveChange, declineChange, getChangeApproval } from "@/lib/api/server-functions-approvals";
import { APPROVAL_DELETE, APPROVAL_UPDATE } from "@/lib/approvals/approval-fixtures";
import { useApprovalChallengeStore } from "@/lib/approvals/challenge-store";
import { failedDecision } from "@/lib/approvals/decision";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

vi.mock("@/lib/api/server-functions", async original => ({ ...(await original<object>()), getMe: vi.fn() }));

vi.mock("@/lib/api/server-functions-approvals", () => ({ approveChange: vi.fn(), declineChange: vi.fn(), getChangeApproval: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const CODE = "one-time-code-1";

const refusal = (status: number, error: string, message = "Refused") => new ApiRequestError(status, { error, message, remedy: "Do this next.", requestId: "req_1" });

const GONE = refusal(404, "not_found", "No open change with this id");

const answer = (approval: ChangeApproval) => vi.mocked(getChangeApproval).mockResolvedValue(approval as never);

const fresh = (patch: Partial<ChangeApproval> = {}, base = APPROVAL_UPDATE): ChangeApproval => ({ ...base, expires_at: new Date(Date.now() + 200_000).toISOString(), ...patch });

function open() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(<QueryClientProvider client={client}><KeyGate><ApprovalPage previewId="chg_1" /></KeyGate></QueryClientProvider>);

    return client;
}

const button = (name: RegExp | string) => screen.findByRole("button", { name });

const noButtons = () => expect(screen.queryByRole("button", { name: /approve|decline|withdraw/i })).toBeNull();

afterEach(cleanup);

beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(getMe).mockResolvedValue(ME_PRO as never);

    useApiKeyStore.setState({ apiKey: "test-key", apiKeyUpdatedAt: 1, hasHydrated: true });

    useApprovalChallengeStore.setState({ byPreview: { chg_1: CODE } });
});

describe("the approval page", () => {
    it("shows the whole change before the buttons and decides nothing by itself", async () => {
        answer(fresh());

        open();

        const approve = await button("Approve");

        for (const text of ["Change price alert alt_1: condition, metadata", /Example Capital \(acct_7f3a9c21\), PRO plan/, /still at version 4/, "No credits", /The format only/, /left$/]) expect(screen.getByText(text)).toBeInTheDocument();

        expect(screen.getAllByText(/"level": "250"/)).toHaveLength(2);

        const after = screen.getByText(/"level": "275.5"/);

        expect(after.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        // The version it is bound to is no change of its own.
        expect(screen.queryByText("version")).toBeNull();

        expect(document.activeElement).toBe(document.body);

        expect(getChangeApproval).toHaveBeenCalledWith({ data: { apiKey: "test-key", previewId: "chg_1" } });

        expect(approveChange).not.toHaveBeenCalled();
    });

    it("two clicks in one tick send one approval; then it says that nothing has run", async () => {
        answer(fresh());

        vi.mocked(approveChange).mockImplementation(() => {
            answer(fresh({ state: "approved" }));

            return Promise.resolve(fresh({ state: "approved" })) as never;
        });

        open();

        const approve = await button("Approve");

        const decline = await button("Decline");

        act(() => {
            approve.click();

            approve.click();

            decline.click();
        });

        expect(await screen.findByText("Nothing has run yet")).toBeInTheDocument();

        expect(screen.getByText(/tell it that you approved. It then applies this change once/)).toBeInTheDocument();

        expect(approveChange).toHaveBeenCalledTimes(1);

        expect(approveChange).toHaveBeenCalledWith({ data: { apiKey: "test-key", challenge: CODE, previewId: "chg_1" } });

        expect(declineChange).not.toHaveBeenCalled();

        // The buttons were at the end of the page: the state takes the focus, never a button.
        expect(document.activeElement).toContainElement(screen.getByText("Nothing has run yet"));

        expect(document.activeElement?.tagName).toBe("DIV");
    });

    it("keeps the answer when the read after it fails", async () => {
        answer(fresh());

        vi.mocked(approveChange).mockImplementation(() => {
            vi.mocked(getChangeApproval).mockRejectedValue(refusal(429, "rate_limited"));

            return Promise.resolve(fresh({ state: "approved" })) as never;
        });

        open();

        fireEvent.click(await button("Approve"));

        expect(await screen.findByText("Nothing has run yet")).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();

        // The change may have been applied since: the page says that it could not look.
        expect(await screen.findByText("The current state could not be read")).toBeInTheDocument();
    });

    it("declines a permanent change, drops the code and offers nothing more", async () => {
        answer(fresh({}, APPROVAL_DELETE));

        vi.mocked(declineChange).mockImplementation(() => {
            answer(fresh({ state: "declined" }, APPROVAL_DELETE));

            return Promise.resolve(fresh({ state: "declined" }, APPROVAL_DELETE)) as never;
        });

        open();

        expect(await screen.findByText("This cannot be undone")).toBeInTheDocument();

        expect(await button("Approve (cannot be undone)")).toBeInTheDocument();

        fireEvent.click(await button("Decline"));

        expect(await screen.findByText("This change was declined")).toBeInTheDocument();

        noButtons();

        expect(useApprovalChallengeStore.getState().byPreview).toEqual({});
    });

    it("an approval can be withdrawn; a refused withdrawal says so", async () => {
        answer(fresh({ state: "approved" }));

        vi.mocked(declineChange).mockRejectedValue(refusal(429, "rate_limited", "Too many requests"));

        open();

        fireEvent.click(await button("Withdraw the approval"));

        expect(await screen.findByText("Your decline was not recorded")).toBeInTheDocument();

        expect(screen.getByText("Too many requests")).toBeInTheDocument();
    });

    it.each([
        ["applied", "This change was applied"],
        ["declined", "This change was declined"],
        ["executing", "This change is being applied"],
        ["failed", "The API refused this change when it was applied"],
        ["outcome_unknown", "It is not known whether this change took effect"],
    ] as const)("state %s: said in words, nothing to click", async (state, title) => {
        answer(fresh({ state }));

        open();

        expect(await screen.findByText(title)).toBeInTheDocument();

        noButtons();
    });

    it("unknown, over or another account's (404): names the account it reads with", async () => {
        vi.mocked(getChangeApproval).mockRejectedValue(GONE);

        open();

        expect(await screen.findByText("No open change behind this link")).toBeInTheDocument();

        expect(screen.getByText(/key of: Example Capital \(acct_7f3a9c21\)/)).toBeInTheDocument();

        noButtons();
    });

    it("a stale tab: the click finds the change expired", async () => {
        answer(fresh());

        vi.mocked(approveChange).mockImplementation(() => {
            vi.mocked(getChangeApproval).mockRejectedValue(GONE);

            return Promise.reject(GONE);
        });

        open();

        fireEvent.click(await button("Approve"));

        expect(await screen.findByText("This change has expired")).toBeInTheDocument();

        noButtons();
    });

    it("decided elsewhere (409): shows where it stands instead of an error", async () => {
        answer(fresh());

        vi.mocked(approveChange).mockImplementation(() => {
            answer(fresh({ state: "declined" }));

            return Promise.reject(refusal(409, "conflict"));
        });

        open();

        fireEvent.click(await button("Approve"));

        expect(await screen.findByText("This change was declined")).toBeInTheDocument();

        await waitFor(() => expect(screen.queryByText("Your approval was not recorded")).toBeNull());
    });

    it.each([[403, "forbidden", "The challenge does not belong to this change"], [429, "rate_limited", "Too many requests"]])("a %i leaves the change open and says what to do", async (status, code, message) => {
        answer(fresh());

        vi.mocked(approveChange).mockRejectedValue(refusal(status, code, message));

        open();

        fireEvent.click(await button("Approve"));

        expect(await screen.findByText("Your approval was not recorded")).toBeInTheDocument();

        expect(screen.getByText(message)).toBeInTheDocument();

        expect(screen.getByText("Do this next.")).toBeInTheDocument();

        expect(await button("Approve")).toBeEnabled();
    });

    it("a read that began before a lost click does not settle it", async () => {
        answer(fresh());

        const client = open();

        await button("Approve");

        let finish: (approval: ChangeApproval) => void = () => {};

        const slow = new Promise<ChangeApproval>((resolve) => {
            finish = resolve;
        });

        vi.mocked(getChangeApproval).mockReturnValue(slow as never);

        void client.refetchQueries({ queryKey: ["v2", "change-approval"] });

        vi.mocked(approveChange).mockRejectedValue(new TypeError("fetch failed"));

        fireEvent.click(await button("Approve"));

        expect(await screen.findByText("It is not known whether your approval arrived")).toBeInTheDocument();

        await act(async () => {
            finish(fresh());

            await new Promise(resolve => setTimeout(resolve, 20));
        });

        expect(screen.getByText("It is not known whether your approval arrived")).toBeInTheDocument();
    });

    it("an approval last seen as open is over later: it does not claim that nothing was changed", async () => {
        answer(fresh({ state: "approved" }));

        const client = open();

        await button("Withdraw the approval");

        vi.mocked(getChangeApproval).mockRejectedValue(GONE);

        await act(() => client.refetchQueries({ queryKey: ["v2", "change-approval"] }));

        expect(await screen.findByText("This approval is over")).toBeInTheDocument();

        noButtons();
    });

    it.each([["a lost connection", new TypeError("fetch failed")], ["the API's own 503", refusal(503, "unavailable")]])("%s is unknown, not failed; only the state read again brings the buttons back", async (_name, failure) => {
        answer(fresh());

        vi.mocked(approveChange).mockRejectedValue(failure);

        open();

        fireEvent.click(await button("Approve"));

        expect(await screen.findByText("It is not known whether your approval arrived")).toBeInTheDocument();

        expect(screen.queryByText(/failed/i)).toBeNull();

        expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();

        expect(getChangeApproval).toHaveBeenCalledTimes(1);

        answer(fresh({ state: "approved" }));

        fireEvent.click(await button("Reload the state"));

        expect(await screen.findByText("Nothing has run yet")).toBeInTheDocument();
    });

    it("without the code of the link it shows the change and asks for the link", async () => {
        useApprovalChallengeStore.setState({ byPreview: { chg_2: CODE } });

        answer(fresh());

        open();

        expect(await screen.findByText("Open the approval link again to decide")).toBeInTheDocument();

        expect(screen.queryByRole("button", { name: /approve|decline/i })).toBeNull();
    });

    it("hidden characters are written out and announced", async () => {
        answer(fresh({ body: { display_name: "bob\u202Enimda\u200B" }, current: null, path_params: { external_user_id: "a\u2028b" }, summary: "Create\u202E end user" }));

        open();

        expect(await screen.findByText("Some values contain characters you cannot see")).toBeInTheDocument();

        expect(screen.getByTestId("approval-page").textContent).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);

        for (const text of [String.raw`"a\u2028b"`, String.raw`Create\u202e end user`]) expect(screen.getByText(text)).toBeInTheDocument();

        expect(screen.getByText(/bob\\u202enimda\\u200b/)).toBeInTheDocument();
    });

    it("a refused key brings the gate; with a working key the same code still decides", async () => {
        vi.mocked(getMe).mockRejectedValue(refusal(401, "unauthorized"));

        answer(fresh());

        open();

        expect(await screen.findByTestId("onboarding-card")).toBeInTheDocument();

        expect(getChangeApproval).not.toHaveBeenCalled();

        vi.mocked(getMe).mockResolvedValue(ME_PRO as never);

        vi.mocked(approveChange).mockResolvedValue(fresh({ state: "approved" }) as never);

        act(() => useApiKeyStore.setState({ apiKey: "other-key", apiKeyUpdatedAt: 2 }));

        fireEvent.click(await button("Approve"));

        await waitFor(() => expect(approveChange).toHaveBeenCalledWith({ data: { apiKey: "other-key", challenge: CODE, previewId: "chg_1" } }));
    });
});

describe("what proves that a decision was not recorded", () => {
    const kind = (error: unknown) => failedDecision("approve", error, 1).kind;

    it("only a refusal the API wrote", () => {
        for (const [status, code] of [[400, "invalid_parameter"], [401, "unauthorized"], [403, "forbidden"], [404, "not_found"], [409, "conflict"], [429, "rate_limited"]] as const) expect(kind(refusal(status, code)), code).toBe("refused");

        for (const [status, code] of [[200, "http_200"], [403, "http_403"], [408, "timeout"], [500, "internal"], [503, "unavailable"], [502, "http_502"], [503, "http_503"], [504, "http_504"]] as const) expect(kind(refusal(status, code)), code).toBe("unknown");

        expect(kind(new TypeError("fetch failed"))).toBe("unknown");
    });

    it("a dashboard version mismatch: refused before the request ran, unknown after", () => {
        const mismatch = (origin: string) => new ApiRequestError(409, { error: "contract_pin_mismatch", extensions: { origin }, message: "Reload" });

        expect(kind(mismatch("client"))).toBe("refused");

        expect(kind(mismatch("server"))).toBe("unknown");
    });
});
