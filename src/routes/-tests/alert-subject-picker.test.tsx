import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";
// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AlertSubjectLookup } from "@/lib/alerts/subject-lookup";
import type {
    AlertSubject,
    AlertSubjectContext,
    AlertSubjectIdentifier,
    AlertSubjectResolution,
} from "@/lib/alerts/subject-selection";
import type { AlertSubjectEntry } from "@/lib/alerts/subject-selection-state";

import { AlertSubjectPicker } from "@/components/alerts/alert-subject-picker";
import { subjectEntryMessage } from "@/lib/alerts/subject-selection-state";

const stock: AlertSubject = {
    cik: "0000320193",
    coverage: "covered",
    exchange: "XNAS",
    isActive: true,
    key: "instrument:AAPL",
    kind: "stock",
    logoUrl: "https://example.test/apple.png",
    name: "Apple Inc.",
    ownRegistrant: true,
    symbol: "AAPL",
};

afterEach(cleanup);

function Harness({
    context = { type: "filing" },
    defaultOpen,
    initialEntries = [],
    initialMarket,
    lookup,
}: {
    lookup: AlertSubjectLookup;
    context?: AlertSubjectContext;
    defaultOpen?: boolean;
    initialEntries?: Array<AlertSubjectEntry>;
    initialMarket?: string;
}) {
    const [entries, setEntries]
        = React.useState<Array<AlertSubjectEntry>>(initialEntries);

    const [draft, setDraft] = React.useState("");

    const [market, setMarket] = React.useState(initialMarket);

    return (
        <>
            <AlertSubjectPicker
                context={context}
                defaultOpen={defaultOpen}
                draft={draft}
                entries={entries}
                lookup={lookup}
                market={market}
                onChange={(next, nextDraft, selectedMarket) => {
                    setEntries(next);

                    setDraft(nextDraft);

                    if (selectedMarket) setMarket(selectedMarket);
                }}
            />
            <output aria-label="Current market">{market}</output>
            <button
                disabled={
                    Boolean(draft.trim())
                    || entries.some(
                        (entry, index) =>
                            subjectEntryMessage(entry, context, index) !== null,
                    )
                }
                type="button"
            >
                Save fixture
            </button>
        </>
    );
}

const lookupFixture = () =>
    ({
        resolve: vi.fn(
            (
                input: AlertSubjectIdentifier,
            ): Promise<AlertSubjectResolution> => Promise.resolve({
                input,
                status: "found",
                subjects: [stock],
            }),
        ),
        search: vi.fn(() => Promise.resolve([stock])),
    }) satisfies AlertSubjectLookup;

const enter = (value: string) => {
    fireEvent.change(
        screen.getByRole("textbox", { name: "Companies and instruments" }),
        { target: { value } },
    );

    fireEvent.keyDown(
        screen.getByRole("textbox", { name: "Companies and instruments" }),
        { key: "Enter" },
    );
};

describe("alert-only subject picker", () => {
    it("can open on mount, and closing an empty search leaves the draft intact", async () => {
        const lookup = lookupFixture();

        render(<Harness defaultOpen lookup={lookup} />);

        const input = screen.getByRole("combobox", { name: "Search companies and instruments" });

        await waitFor(() => expect(input).toHaveFocus());

        fireEvent.keyDown(input, { key: "Escape" });

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

        expect(screen.getByRole("textbox", { name: "Companies and instruments" })).toHaveValue("");

        expect(lookup.search).not.toHaveBeenCalled();

        expect(lookup.resolve).not.toHaveBeenCalled();
    });

    it("keeps the checkbox selected after exact resolution replaces the search key, and toggles it off", async () => {
        const lookup = lookupFixture();

        lookup.resolve.mockImplementation(input => Promise.resolve({ input, status: "found", subjects: [{ ...stock, key: "stock:AAPL:320193" }] }));

        render(<Harness lookup={lookup} />);

        fireEvent.click(screen.getByRole("button", { name: "Search companies and instruments" }));

        fireEvent.change(screen.getByRole("combobox", { name: "Search companies and instruments" }), { target: { value: "aapl" } });

        fireEvent.click(await screen.findByRole("button", { name: /AAPL.*Apple Inc/u }));

        await waitFor(() => expect(lookup.resolve).toHaveBeenCalledTimes(1));

        await act(() => Promise.resolve());

        const row = screen.getByRole("button", { name: /AAPL.*Apple Inc/u });

        expect(row).toHaveAttribute("aria-pressed", "true");

        expect(row.querySelector("[data-slot=\"search-result-checkbox\"]")).toHaveAttribute("data-state", "checked");

        fireEvent.click(row);

        expect(screen.queryByRole("button", { name: "Remove AAPL" })).toBeNull();

        expect(row).toHaveAttribute("aria-pressed", "false");
    });

    it("toggles multiple result checkboxes without closing the search", async () => {
        const microsoft: AlertSubject = {
            ...stock,
            key: "instrument:MSFT",
            name: "Microsoft Corp.",
            symbol: "MSFT",
        };

        const lookup = lookupFixture();

        lookup.search.mockResolvedValue([stock, microsoft]);

        lookup.resolve.mockImplementation(input => Promise.resolve({
            input,
            status: "found",
            subjects: [input.value === "MSFT" ? microsoft : stock],
        }));

        render(<Harness lookup={lookup} />);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Search companies and instruments",
            }),
        );

        fireEvent.change(
            screen.getByRole("combobox", {
                name: "Search companies and instruments",
            }),
            { target: { value: "stock" } },
        );

        const apple = await screen.findByRole("button", {
            name: /AAPL.*Apple Inc/u,
        });

        const microsoftRow = screen.getByRole("button", {
            name: /MSFT.*Microsoft/u,
        });

        const appleMark = apple.querySelector(
            "[data-slot=\"search-result-checkbox\"]",
        );

        const microsoftMark = microsoftRow.querySelector(
            "[data-slot=\"search-result-checkbox\"]",
        );

        if (!appleMark || !microsoftMark)
            throw new Error("Selection checkboxes missing");

        fireEvent.click(appleMark);

        const refreshedMicrosoft = await screen.findByRole("button", { name: /MSFT.*Microsoft/u });

        fireEvent.click(refreshedMicrosoft);

        const refreshedApple = screen.getByRole("button", { name: /AAPL.*Apple Inc/u });

        expect(refreshedApple).toHaveAttribute("aria-pressed", "true");

        expect(refreshedMicrosoft).toHaveAttribute("aria-pressed", "true");

        fireEvent.click(refreshedApple);

        expect(refreshedApple.querySelector("[data-slot=\"search-result-checkbox\"]")).toHaveAttribute("data-state", "unchecked");

        expect(refreshedMicrosoft.querySelector("[data-slot=\"search-result-checkbox\"]")).toHaveAttribute("data-state", "checked");

        expect(
            screen.getByRole("button", { name: "Done" }),
        ).toBeInTheDocument();
    });

    it("bounds paid verification to the active selection limit and verifies a newly in-range item after removal", async () => {
        const lookup = lookupFixture();

        lookup.resolve.mockImplementation(input => Promise.resolve({
            input,
            status: "found",
            subjects: [
                {
                    ...stock,
                    key: `instrument:${input.value}`,
                    symbol: input.value,
                },
            ],
        }));

        const initialEntries: Array<AlertSubjectEntry> = Array.from(
            { length: 200 },
            (_unused, index) => ({
                input: { kind: "symbol", value: `SYM${index}` },
                status: "pending",
            }),
        );

        render(<Harness initialEntries={initialEntries} lookup={lookup} />);

        await waitFor(() => expect(lookup.resolve).toHaveBeenCalledTimes(100));

        expect(
            lookup.resolve.mock.calls.some(
                ([input]) => input.value === "SYM100",
            ),
        ).toBe(false);

        fireEvent.click(screen.getByRole("button", { name: "Remove SYM0" }));

        await waitFor(() => expect(lookup.resolve).toHaveBeenCalledTimes(101));

        expect(
            lookup.resolve.mock.calls.some(
                ([input]) => input.value === "SYM100",
            ),
        ).toBe(true);
    });

    it("does not resolve a selection for Macro and keeps single-target excess entries removable", async () => {
        const lookup = lookupFixture();

        const initialEntries: Array<AlertSubjectEntry> = ["AAPL", "MSFT"].map(
            value => ({
                input: { kind: "symbol", value },
                status: "pending",
            }),
        );

        const view = render(
            <Harness
                context={{ type: "macro" }}
                initialEntries={initialEntries}
                lookup={lookup}
            />,
        );

        expect(lookup.resolve).not.toHaveBeenCalled();

        view.rerender(
            <Harness
                context={{ type: "price" }}
                initialEntries={initialEntries}
                lookup={lookup}
            />,
        );

        await waitFor(() => expect(lookup.resolve).toHaveBeenCalledTimes(1));

        expect(
            screen.getByRole("button", { name: "Remove MSFT" }),
        ).toBeInTheDocument();
    });

    it("an explicit stock pick fixes the old crypto market without losing an original CIK", async () => {
        const lookup = lookupFixture();

        const initialEntries: Array<AlertSubjectEntry> = [
            {
                input: { kind: "cik", value: "0000320193" },
                status: "error",
                subject: stock,
            },
        ];

        render(
            <Harness
                context={{ type: "price" }}
                initialEntries={initialEntries}
                initialMarket="crypto"
                lookup={lookup}
            />,
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Search companies and instruments",
            }),
        );

        fireEvent.change(
            screen.getByRole("combobox", {
                name: "Search companies and instruments",
            }),
            { target: { value: "apple" } },
        );

        fireEvent.click(
            await screen.findByRole("button", { name: /AAPL.*Apple Inc/u }),
        );

        await waitFor(() =>
            expect(
                screen.getByRole("status", { name: "Current market" }),
            ).toHaveTextContent("us_stock"),
        );

        expect(
            screen.getByRole("button", { name: "Remove 0000320193" }),
        ).toBeInTheDocument();

        expect(lookup.resolve).toHaveBeenLastCalledWith(
            { kind: "cik", value: "0000320193" },
            { type: "price" },
            stock,
            "us_stock",
        );
    });

    it("retains a numeric search pick as CIK rather than silently replacing it with a ticker", async () => {
        const lookup = lookupFixture();

        render(<Harness lookup={lookup} />);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Search companies and instruments",
            }),
        );

        fireEvent.change(
            screen.getByRole("combobox", {
                name: "Search companies and instruments",
            }),
            { target: { value: "320193" } },
        );

        fireEvent.click(
            await screen.findByRole("button", { name: /AAPL.*Apple Inc/u }),
        );

        fireEvent.click(screen.getByRole("button", { name: "Done" }));

        await screen.findByRole("button", { name: "Remove 0000320193" });

        expect(lookup.resolve.mock.calls[0][0]).toEqual({
            kind: "cik",
            value: "0000320193",
        });
    });

    it("deduplicates newly typed aliases after asynchronous resolution while retaining seeded dual identities", async () => {
        const lookup = lookupFixture();

        const view = render(<Harness lookup={lookup} />);

        enter("AAPL");

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Save fixture" }),
            ).toBeEnabled(),
        );

        enter("320193");

        await waitFor(() => expect(lookup.resolve).toHaveBeenCalledTimes(2));

        await waitFor(() =>
            expect(
                screen.queryByRole("button", { name: "Remove 0000320193" }),
            ).toBeNull(),
        );

        expect(
            screen.getByRole("button", { name: "Remove AAPL" }),
        ).toBeInTheDocument();

        view.unmount();

        render(
            <Harness
                initialEntries={[
                    {
                        input: { kind: "symbol", value: "AAPL" },
                        preserveWireIdentity: true,
                        status: "pending",
                    },
                    {
                        input: { kind: "cik", value: "0000320193" },
                        preserveWireIdentity: true,
                        status: "pending",
                    },
                ]}
                lookup={lookup}
            />,
        );

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Save fixture" }),
            ).toBeEnabled(),
        );

        expect(
            screen.getByRole("button", { name: "Remove AAPL" }),
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", { name: "Remove 0000320193" }),
        ).toBeInTheDocument();
    });

    it("verifies entered identifiers and gives an unknown a red accessible reason", async () => {
        const lookup = lookupFixture();

        lookup.resolve.mockResolvedValue({
            input: { kind: "symbol", value: "UNKNOWN" },
            status: "unknown",
            subjects: [],
        });

        render(<Harness lookup={lookup} />);

        enter("unknown");

        await screen.findByText(/UNKNOWN: not found/);

        expect(screen.getByText("UNKNOWN")).toHaveClass("text-destructive");

        expect(
            screen.getByRole("button", { name: "Save fixture" }),
        ).toBeDisabled();

        expect(
            screen.getByRole("textbox", { name: "Companies and instruments" }),
        ).toHaveAttribute("aria-invalid", "true");
    });

    it("does not restore a removed entry after late verification", async () => {
        let finish: (value: AlertSubjectResolution) => void = () => undefined;

        const lookup = lookupFixture();

        lookup.resolve.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );

        render(<Harness lookup={lookup} />);

        enter("AAPL");

        await waitFor(() => expect(lookup.resolve).toHaveBeenCalledTimes(1));

        fireEvent.click(screen.getByRole("button", { name: "Remove AAPL" }));

        await act(() => {
            finish({
                input: { kind: "symbol", value: "AAPL" },
                status: "found",
                subjects: [stock],
            });

            return Promise.resolve();
        });

        expect(
            screen.queryByRole("button", { name: "Remove AAPL" }),
        ).toBeNull();
    });

    it("separates failed verification from not found and retries only on request", async () => {
        const lookup = lookupFixture();

        lookup.resolve.mockRejectedValueOnce(
            new Error("Rate limit; retry later"),
        );

        render(<Harness lookup={lookup} />);

        enter("AAPL");

        await screen.findByText(/Rate limit; retry later/);

        expect(screen.queryByText(/not found/)).toBeNull();

        expect(lookup.resolve).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Save fixture" }),
            ).toBeEnabled(),
        );

        expect(lookup.resolve).toHaveBeenCalledTimes(2);
    });

    it("retains unfinished text on a switch to Macro and requires clearing or resolving it", () => {
        const lookup = lookupFixture();

        const view = render(<Harness lookup={lookup} />);

        fireEvent.change(
            screen.getByRole("textbox", { name: "Companies and instruments" }),
            { target: { value: "IBM" } },
        );

        view.rerender(<Harness context={{ type: "macro" }} lookup={lookup} />);

        expect(
            screen.getByRole("textbox", { name: "Companies and instruments" }),
        ).toHaveValue("IBM");

        expect(
            screen.getByRole("button", { name: "Save fixture" }),
        ).toBeDisabled();

        enter("IBM");

        expect(screen.getByText(/no instrument selection/)).toBeInTheDocument();
    });

    it("reuses the search identity tile and tabs without People, then retains a selected result", async () => {
        const lookup = lookupFixture();

        render(<Harness lookup={lookup} />);

        fireEvent.click(
            screen.getByRole("button", {
                name: "Search companies and instruments",
            }),
        );

        expect(screen.queryByRole("tab", { name: "People" })).toBeNull();

        fireEvent.click(screen.getByRole("tab", { name: "Stocks" }));

        fireEvent.change(
            screen.getByRole("combobox", {
                name: "Search companies and instruments",
            }),
            { target: { value: "apple" } },
        );

        await waitFor(() =>
            expect(lookup.search).toHaveBeenCalledWith("apple", ["stock"]),
        );

        fireEvent.click(
            await screen.findByRole("button", { name: /AAPL.*Apple Inc/u }),
        );

        fireEvent.click(screen.getByRole("button", { name: "Done" }));

        await waitFor(() =>
            expect(
                screen.getByRole("button", { name: "Save fixture" }),
            ).toBeEnabled(),
        );

        expect(
            screen.getByRole("button", { name: "Remove AAPL" }),
        ).toBeInTheDocument();
    });
});
