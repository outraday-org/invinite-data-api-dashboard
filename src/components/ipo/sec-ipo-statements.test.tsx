// @vitest-environment jsdom
import type { ReactNode } from "react";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { V2Ipo, V2IposResponse } from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";
import { V2_IPOS } from "@/lib/sec/v2-fixtures";

import { SecIpoStatements } from "./sec-ipo-statements";

const mocks = vi.hoisted(() => ({ useIpo: vi.fn(), useIpoFinancials: vi.fn(), useV2IposInfinite: vi.fn() }));

vi.mock("@/lib/api/queries", () => mocks);

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

const base: V2Ipo = { ...V2_IPOS.data[0], has_financials: true };

const page = (data: Array<V2Ipo>, meta: V2IposResponse["meta"] = V2_IPOS.meta): V2IposResponse => ({ ...V2_IPOS, data, has_more: false, meta, next_cursor: null });

function metadata(pages: Array<V2IposResponse>) {
    mocks.useV2IposInfinite.mockReturnValue({ data: { pages }, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false, isLoading: false });
}

function FilerStatements({ cik }: { cik: string }) {
    const [selectedId, onSelect] = useState<string | undefined>();

    return <SecIpoStatements cik={cik} onSelect={onSelect} selectedId={selectedId} />;
}

beforeEach(() => {
    vi.resetAllMocks();

    metadata([page([base])]);

    mocks.useIpo.mockReturnValue({ data: null, error: null, isLoading: false });

    mocks.useIpoFinancials.mockReturnValue({ data: null, error: null, isPending: true });
});

afterEach(cleanup);

describe("SEC filer IPO statements", () => {
    it("opens the offering a saved link names by an earlier id of it", () => {
        mocks.useIpo.mockImplementation((ipoId: string) => ({ data: ipoId === "l-EARLIER" ? base : null, error: null, isLoading: false }));

        render(<SecIpoStatements cik="2156369" onSelect={vi.fn()} selectedId="l-EARLIER" />);

        expect(screen.getByRole("dialog")).toHaveTextContent(base.sources.registration?.track_key ?? "");

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(base.ipo_id, expect.anything());
    });

    it("asks for no single offering while the selection is in the list", () => {
        render(<SecIpoStatements cik="2156369" onSelect={vi.fn()} selectedId={base.ipo_id} />);

        expect(mocks.useIpo).toHaveBeenLastCalledWith("");
    });

    it("says so when an id is no offering of this filer", () => {
        render(<SecIpoStatements cik="2156369" onSelect={vi.fn()} selectedId="r-0000000001-333-1" />);

        expect(screen.getByText("The selected offering is not in this filer's loaded IPO offerings.")).toBeInTheDocument();

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("does not call a selection missing when its lookup failed", () => {
        mocks.useIpo.mockReturnValue({ data: null, error: new ApiRequestError(500, { error: "internal_error", message: "Try again." }), isLoading: false });

        render(<SecIpoStatements cik="2156369" onSelect={vi.fn()} selectedId="l-EARLIER" />);

        expect(screen.getByText("Failed to load the selected offering")).toBeInTheDocument();

        expect(screen.queryByText("The selected offering is not in this filer's loaded IPO offerings.")).not.toBeInTheDocument();
    });

    it("normalizes the exact CIK, needs no lifecycle/form inference and loads statements only on selection", () => {
        render(<FilerStatements cik="0002156369" />);

        expect(mocks.useV2IposInfinite).toHaveBeenLastCalledWith({ company: "2156369", limit: 50 }, { automaticRefresh: false, enabled: true });

        expect(screen.getByRole("heading", { name: "IPO statements" })).toBeInTheDocument();

        expect(screen.getByText(base.ipo_id)).toBeInTheDocument();

        expect(mocks.useIpoFinancials).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: /View registration statements/ }));

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(base.ipo_id, expect.objectContaining({
            basis: "as_reported",
            trackKey: base.sources.registration?.track_key,
        }));

        expect(screen.getByRole("dialog")).toHaveTextContent(base.sources.registration?.track_key ?? "");
    });

    it("requires explicit choice between sibling registrations and preserves ready F-1 and pending S-1 actions", () => {
        const registration = base.sources.registration;

        if (!registration) throw new Error("The fixture requires a registration");

        const pending: V2Ipo = { ...base, has_financials: null, ipo_id: "r-0002156369-333-320002", sources: { ...base.sources, registration: { ...registration, track_key: "333-320002" } } };

        const pendingForeign: V2Ipo = {
            ...base,
            has_financials: null,
            ipo_id: "r-0002156369-333-320003",
            sources: { ...base.sources, registration: { ...registration, form_family: "F-1", track_key: "333-320003" } },
        };

        const foreign: V2Ipo = { ...base, sources: { ...base.sources, registration: { ...registration, form_family: "F-1" } } };

        metadata([page([foreign, pending, pendingForeign, { ...base, has_financials: false, ipo_id: "r-unavailable" }, { ...base, has_financials: false, ipo_id: "l-calendar", sources: { ...base.sources, registration: null } }])]);

        render(<FilerStatements cik="2156369" />);

        const actions = screen.getAllByRole("button", { name: /View registration statements/ });

        expect(actions).toHaveLength(3);

        expect(actions[0]).toHaveTextContent("Financials");

        expect(actions[1]).toHaveTextContent("View statements");

        expect(actions[2]).toHaveTextContent("View statements");

        expect(screen.getByText("S-1 · 333-320002")).toBeInTheDocument();

        expect(screen.getByText("F-1 · 333-320003")).toBeInTheDocument();

        expect(mocks.useIpoFinancials).not.toHaveBeenCalled();

        fireEvent.click(actions[1]);

        expect(mocks.useIpoFinancials).toHaveBeenLastCalledWith(pending.ipo_id, expect.objectContaining({
            basis: "as_reported",
            trackKey: "333-320002",
        }));

        expect(mocks.useIpoFinancials).not.toHaveBeenCalledWith(foreign.ipo_id, expect.anything());
    });

    it("rejects foreign and conflicting registration CIKs, including a stale selection after a CIK change", () => {
        const { rerender } = render(<FilerStatements cik="2156369" />);

        fireEvent.click(screen.getByRole("button", { name: /View registration statements/ }));

        expect(screen.getByRole("dialog")).toBeInTheDocument();

        mocks.useIpoFinancials.mockClear();

        rerender(<FilerStatements cik="2116411" />);

        expect(screen.queryByRole("dialog")).toBeNull();

        expect(screen.queryByRole("button", { name: /View registration statements/ })).toBeNull();

        expect(mocks.useIpoFinancials).not.toHaveBeenCalled();

        expect(screen.getByText("Some offerings could not be matched to this SEC filer.")).toBeInTheDocument();

        metadata([page([{ ...base, company: { cik: "2116411", ticker: null } }])]);

        rerender(<FilerStatements cik="2116411" />);

        expect(screen.queryByRole("button", { name: /View registration statements/ })).toBeNull();
    });

    it("accepts a track's exact CIK without a company row and disables invalid CIK lookups", () => {
        metadata([page([{ ...base, company: null }])]);

        const { rerender } = render(<SecIpoStatements cik="2156369" onSelect={vi.fn()} />);

        expect(screen.getByRole("button", { name: /View registration statements/ })).toBeInTheDocument();

        rerender(<SecIpoStatements cik="0" onSelect={vi.fn()} />);

        expect(mocks.useV2IposInfinite).toHaveBeenLastCalledWith({ company: "", limit: 50 }, { automaticRefresh: false, enabled: false });

        expect(screen.queryByRole("button", { name: /View registration statements/ })).toBeNull();
    });

    it("keeps pending/partial metadata and errors visible instead of claiming no IPOs", () => {
        metadata([page([], { coverage: { state: "pending" } })]);

        const { rerender } = render(<FilerStatements cik="2156369" />);

        expect(screen.getByRole("heading", { name: "IPO statements" })).toBeInTheDocument();

        expect(screen.getByText("Pending")).toBeInTheDocument();

        expect(screen.getByText("IPO offering metadata is not ready yet.")).toBeInTheDocument();

        expect(screen.queryByText(/30\s*s|asked again|poll/i)).toBeNull();

        metadata([page([], { coverage: { state: "partial" } }), page([])]);

        rerender(<FilerStatements cik="2156369" />);

        expect(screen.getByText("Partial")).toBeInTheDocument();

        mocks.useV2IposInfinite.mockReturnValue({ data: null, error: new ApiRequestError(503, { error: "unavailable", message: "IPO metadata unavailable" }), hasNextPage: false, isLoading: false });

        rerender(<FilerStatements cik="2156369" />);

        expect(screen.getByText("IPO metadata unavailable")).toBeInTheDocument();

        // A pre-IPO filer without an instrument: the API's company resolver refuses it, which is no "unknown" filer.
        mocks.useV2IposInfinite.mockReturnValue({ data: null, error: new ApiRequestError(404, { error: "not_covered", message: "No instrument is known for 2005295 (GET /v1/instruments?q=)" }), hasNextPage: false, isLoading: false });

        rerender(<FilerStatements cik="2005295" />);

        expect(screen.getByText("This filer's IPO offerings can't be looked up by CIK yet")).toBeInTheDocument();

        expect(screen.queryByText("Not known to the SEC store")).toBeNull();

        metadata([page([])]);

        rerender(<FilerStatements cik="2156369" />);

        expect(screen.queryByRole("heading", { name: "IPO statements" })).toBeNull();
    });

    it("shows real statement pending readiness after selection, never an empty or zero statement", () => {
        mocks.useIpoFinancials.mockReturnValue({
            data: {
                meta: {
                    coverage: { state: "pending" },
                    selector: { as_of: null, basis: "as_reported", filing: null, mode: "current", reported_only: false, with_formula: true },
                },
                periods: [],
            },
            error: null,
            isPending: false,
        });

        render(<FilerStatements cik="2156369" />);

        fireEvent.click(screen.getByRole("button", { name: /View registration statements/ }));

        const dialog = within(screen.getByRole("dialog"));

        expect(dialog.getByText("Registration statements are not ready yet.")).toBeInTheDocument();

        expect(dialog.queryByText("No periods were reported for this statement.")).toBeNull();

        expect(dialog.queryByRole("table")).toBeNull();
    });
});
