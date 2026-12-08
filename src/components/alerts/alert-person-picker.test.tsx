// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertPersonFold } from "@/lib/alerts/alert-person-options";

import { AlertPersonPicker } from "./alert-person-picker";

type Answer = { data: AlertPersonFold | null; error: Error | null; isLoading: boolean };

const hook = vi.hoisted(() => {
    const idle: Answer = { data: null, error: null, isLoading: false };

    return { answer: idle, useOptions: vi.fn() };
});

vi.mock("@/lib/api/queries", () => ({ useAlertPersonOptions: (args: unknown) => {
    hook.useOptions(args);

    return hook.answer;
} }));

const answer = (patch: Partial<Answer>) => {
    hook.answer = { data: null, error: null, isLoading: false, ...patch };
};

const ADAMS = { cik: "1631982", detail: "SVP, General Counsel", name: "Adams Katherine L" };

const COOK = { cik: "1214156", detail: "Chief Executive Officer", name: "Cook Timothy D" };

const picker = (props: Partial<Parameters<typeof AlertPersonPicker>[0]> = {}) => (
    <AlertPersonPicker field="owners" id="owners" issuers={["0000320193"]} onChange={vi.fn()} value="" {...props} />
);

beforeEach(() => {
    answer({});

    hook.useOptions.mockClear();
});

afterEach(cleanup);

describe("AlertPersonPicker", () => {
    it("asks for a company first, offers no CIK entry, and keeps a stored CIK as a removable chip", () => {
        answer({});

        const onChange = vi.fn();

        render(picker({ issuers: [], onChange, value: "0001214156" }));

        expect(screen.getByText("Pick a company first to choose its insiders")).toBeInTheDocument();

        expect(screen.queryByRole("textbox")).toBeNull();

        expect(screen.queryByRole("button", { name: "Insiders" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Remove CIK 1214156" }));

        expect(onChange).toHaveBeenCalledWith("");
    });

    it("says so for fund managers too", () => {
        answer({});

        render(picker({ field: "managers", issuers: [] }));

        expect(screen.getByText("Pick a company first to choose its fund managers")).toBeInTheDocument();
    });

    it("shows a row skeleton while the first rows load", () => {
        answer({ isLoading: true });

        render(picker({ value: "1214156" }));

        expect(hook.useOptions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));

        fireEvent.click(screen.getByRole("button", { name: "Insiders" }));

        expect(hook.useOptions).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));

        expect(screen.getByRole("status", { name: "Loading insiders" })).toBeInTheDocument();

        // A stored pick stays removable while the choices load.
        expect(screen.getByRole("button", { name: "Remove CIK 1214156" })).toBeInTheDocument();
    });

    it("says when the issuers have nobody", () => {
        answer({ data: { capped: false, people: [] } });

        render(picker({ field: "managers" }));

        fireEvent.click(screen.getByRole("button", { name: "Fund managers" }));

        expect(screen.getByText("No fund managers found")).toBeInTheDocument();
    });

    it("shows a refusal as the API's message", () => {
        answer({ error: new Error("Your plan does not include insider trades.") });

        render(picker());

        fireEvent.click(screen.getByRole("button", { name: "Insiders" }));

        expect(screen.getByRole("alert")).toHaveTextContent("Your plan does not include insider trades.");
    });

    it("names stored CIKs, keeps an unexplained one as its formatted CIK, and stores a picked one's bare CIK", async () => {
        answer({ data: { capped: true, people: [ADAMS, COOK] } });

        const onChange = vi.fn();

        render(picker({ onChange, value: "0001214156, 999" }));

        const chips = screen.getByRole("list", { name: "Chosen insiders" });

        expect(chips).toHaveTextContent("Cook Timothy D");

        expect(chips).toHaveTextContent("CIK 999");

        expect(screen.getByText("Showing insiders from the newest 200 trades.")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Insiders" }));

        fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Adams Katherine L · SVP, General Counsel" }));

        expect(onChange).toHaveBeenLastCalledWith("1631982, 1214156, 999");

        expect(screen.queryByRole("menuitem", { name: /Add/u })).toBeNull();
    });
});
