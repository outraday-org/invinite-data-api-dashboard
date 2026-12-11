// @vitest-environment jsdom
import type * as React from "react";

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { V2MetaCoverage } from "@/lib/api/types";

import { HolderChangesList, HoldersList, HoldersOverview } from "@/components/sec/holder-views";
import { SecPortfolioView } from "@/components/sec/sec-filer-views";
import { SecListFrame } from "@/components/sec/sec-list-frame";
import { ApiRequestError } from "@/lib/api/errors";
import { V2_FILER_HOLDING_CHANGES, V2_FILER_HOLDINGS, V2_HOLDER_CHANGES, V2_HOLDERS_13F, V2_HOLDERS_OVERVIEW } from "@/lib/sec/v2-fixtures";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, params = {}, search = {}, to }: { children: React.ReactNode; params?: Record<string, string>; search?: Record<string, string | undefined>; to: string }) => {
        const query = new URLSearchParams(Object.entries(search).filter((entry): entry is [string, string] => entry[1] !== undefined)).toString();

        return <a href={`${Object.entries(params).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}${query ? `?${query}` : ""}`}>{children}</a>;
    },
}));

afterEach(cleanup);

const list = { error: null, hasNextPage: false, isFetchingNextPage: false, isLoading: false, onLoadMore: () => undefined };

const latest = "Latest processed filing: Nov 25, 2026";

const partial = "13F coverage is incomplete for this quarter. Some reported holders may be missing.";

const comparison = "Comparisons may be omitted when current or prior snapshots, or required amounts, are unavailable.";

const holders = (coverage: V2MetaCoverage) => ({ ...V2_HOLDERS_13F, meta: { ...V2_HOLDERS_13F.meta, coverage, reason: "coverage_partial" } });

describe("13F coverage in the actual list components", () => {
    it.each(["complete", "partial"] as const)("labels the latest filing once on %s data and hides legacy through", (state) => {
        render(<HoldersList source="13f" state={{ ...list, pages: [holders({ latest_processed_filing_date: "2026-11-25", state, through: "2026-11-24" })] }} />);

        expect(screen.getAllByText(latest)).toHaveLength(1);

        expect(screen.queryByText(/through /)).toBeNull();

        expect(screen.queryByTestId("holders-note")).toBeNull();

        expect(screen.queryByText(/Not every report/)).toBeNull();

        expect(screen.queryAllByText(partial)).toHaveLength(state === "partial" ? 1 : 0);
    });

    it.each([undefined, null, "2026-02-30", "bad-date"])("safely omits an absent or invalid latest date %s", (date) => {
        render(<HoldersList source="13f" state={{ ...list, pages: [holders({ latest_processed_filing_date: date, state: "complete", through: "2026-11-25" })] }} />);

        expect(screen.queryByText(/Latest processed filing/)).toBeNull();

        expect(screen.queryByText(/through /)).toBeNull();
    });

    it("keeps later partial coverage in the notice and toolbar, even at pagination end", () => {
        const second = { ...holders({ latest_processed_filing_date: "2026-11-25", state: "partial" }), data: [] };

        render(<HoldersList source="13f" state={{ ...list, pages: [holders({ state: "complete" }), second] }} />);

        expect(screen.getAllByText(partial)).toHaveLength(1);

        expect(screen.getByText(latest)).toBeInTheDocument();

        expect(within(screen.getByTestId("v2-meta-line")).queryByText("Complete")).toBeNull();

        expect(screen.getByRole("table")).toBeInTheDocument();
    });

    it("an earlier partial page cannot become complete after loading another page", () => {
        render(<HoldersList source="13f" state={{ ...list, pages: [holders({ state: "partial" }), { ...holders({ state: "complete" }), data: [] }] }} />);

        expect(screen.getByText(partial)).toBeInTheDocument();
    });

    it.each(["partial", "pending"] as const)("empty %s is not a genuine no-holders answer or a promise to retry", (state) => {
        render(<HoldersList source="13f" state={{ ...list, pages: [{ ...holders({ state }), data: [] }] }} />);

        expect(screen.queryByText(/No institutional holders/)).toBeNull();

        expect(screen.queryByText(/asked again|more rows are coming/i)).toBeNull();
    });

    it("a complete empty answer remains genuine when the filing date is absent", () => {
        const coverage: V2MetaCoverage = { state: "complete", through: "2026-11-25" };

        render(<HoldersList source="13f" state={{ ...list, pages: [{ ...holders(coverage), data: [] }] }} />);

        expect(screen.getByText("No institutional holders reported for this quarter.")).toBeInTheDocument();

        expect(screen.queryByText(/Latest processed filing|through /)).toBeNull();
    });

    it("retains rows after a next-page error, and loading keeps the table's loading state", () => {
        const { rerender } = render(<HoldersList source="13f" state={{ ...list, isLoading: true, pages: [] }} />);

        expect(screen.queryByText(/No institutional holders/)).toBeNull();

        rerender(<HoldersList source="13f" state={{ ...list, error: new ApiRequestError(503, { error: "unavailable", message: "Source unavailable" }), pages: [holders({ state: "partial" })] }} />);

        expect(within(screen.getByRole("table")).getByRole("link", { name: "VANGUARD GROUP INC" })).toBeInTheDocument();

        expect(screen.getByText("Source unavailable")).toBeInTheDocument();
    });

    it("renders older responses with no coverage metadata safely", () => {
        render(<HoldersList source="13f" state={{ ...list, pages: [{ ...V2_HOLDERS_13F, meta: {} }] }} />);

        expect(screen.getByRole("table")).toBeInTheDocument();

        expect(screen.queryByText(/Latest processed filing|through |13F coverage is incomplete/)).toBeNull();
    });

    it("does not suppress a genuine through boundary for another SEC family", () => {
        render(<SecListFrame columns={[{ accessorKey: "value", header: "Value" }]} emptyText="No filings." errorTitle="Failed" operationId="listFilings" state={{ ...list, pages: [{ data: [{ value: "known" }], meta: { coverage: { state: "partial", through: "2026-11-25" } } }] }} />);

        expect(screen.getByText("Complete through Nov 25, 2026")).toBeInTheDocument();

        expect(screen.getByText("through Nov 25, 2026")).toBeInTheDocument();
    });
});

describe("source-scoped overview and manager research views", () => {
    it("puts the latest filing only in an answered 13F section, separate from quarter and combined metadata", () => {
        const sections = V2_HOLDERS_OVERVIEW.meta.sections!.map(section => ({ ...section, latest_processed_filing_date: "2026-11-25", state: section.source === "13f" ? "partial" as const : section.state }));

        render(<HoldersOverview onShowAll={() => undefined} state={{ ...list, pages: [{ ...V2_HOLDERS_OVERVIEW, meta: { ...V2_HOLDERS_OVERVIEW.meta, sections } }] }} />);

        expect(screen.getAllByText(latest)).toHaveLength(1);

        expect(within(screen.getByTestId("holders-section-13f")).getByText(latest)).toBeInTheDocument();

        expect(within(screen.getByTestId("holders-section-13f")).getByText("as of Sep 30, 2026")).toBeInTheDocument();

        expect(within(screen.getByTestId("holders-section-nport")).queryByText(latest)).toBeNull();

        expect(within(screen.getByTestId("holders-section-issuer_file")).queryByText(latest)).toBeNull();

        expect(screen.getAllByText(partial)).toHaveLength(1);
    });

    it("does not turn an unrelated partial source or refused 13F section into a filing-gap claim", () => {
        const sections = V2_HOLDERS_OVERVIEW.meta.sections!.map(section => section.source === "13f"
            ? { ...section, latest_processed_filing_date: "2026-11-25", reason: "fund_cusip_unknown", state: "not_covered" as const }
            : { ...section, reason: "coverage_partial", state: "partial" as const });

        render(<HoldersOverview onShowAll={() => undefined} state={{ ...list, pages: [{ ...V2_HOLDERS_OVERVIEW, meta: { ...V2_HOLDERS_OVERVIEW.meta, sections } }] }} />);

        expect(screen.queryByText(latest)).toBeNull();

        expect(screen.queryByText(partial)).toBeNull();

        expect(screen.getByText(/fund's own CUSIP is not known/)).toBeInTheDocument();

        expect(within(screen.getByTestId("holders-section-nport")).getByText(/list may be incomplete/)).toBeInTheDocument();
    });

    it.each(["holder", "security"] as const)("explains possible unproven comparisons on the %s Changes view", (subject) => {
        const page = subject === "holder" ? V2_HOLDER_CHANGES : V2_FILER_HOLDING_CHANGES;

        const coverage: V2MetaCoverage = { latest_processed_filing_date: "2026-11-25", state: "partial" };

        render(<HolderChangesList state={{ ...list, pages: [{ ...page, meta: { ...page.meta, coverage } }] }} subject={subject} />);

        expect(screen.getAllByText("13F comparisons may be incomplete.")).toHaveLength(1);

        expect(screen.getAllByText(comparison)).toHaveLength(1);

        expect(screen.getAllByText(latest)).toHaveLength(1);

        expect(screen.queryByText(/through |Some reported holders may be missing/)).toBeNull();
    });

    it("a partial empty Changes answer does not assert no position changes", () => {
        render(<HolderChangesList state={{ ...list, pages: [{ ...V2_HOLDER_CHANGES, data: [], meta: { coverage: { state: "partial" } } }] }} />);

        expect(screen.queryByText("No position changes for these filters.")).toBeNull();

        expect(screen.getByText(comparison)).toBeInTheDocument();
    });

    it.each(["holder", "security"] as const)("a complete empty %s Changes answer keeps its latest date and genuine empty", (subject) => {
        const page = subject === "holder" ? V2_HOLDER_CHANGES : V2_FILER_HOLDING_CHANGES;

        const coverage: V2MetaCoverage = { latest_processed_filing_date: "2026-11-25", state: "complete" };

        render(<HolderChangesList state={{ ...list, pages: [{ ...page, data: [], meta: { coverage } }] }} subject={subject} />);

        expect(screen.getByText("No position changes for these filters.")).toBeInTheDocument();

        expect(screen.getByText(latest)).toBeInTheDocument();

        expect(screen.queryByText(comparison)).toBeNull();
    });

    it("uses the same combined portfolio coverage for notice, toolbar and empty state", () => {
        const first = { ...V2_FILER_HOLDINGS, data: [], meta: { ...V2_FILER_HOLDINGS.meta, coverage: { state: "complete" as const, through: "2026-11-24" } } };

        const second = { ...first, meta: { ...first.meta, coverage: { latest_processed_filing_date: "2026-11-25", state: "partial" as const } } };

        render(<SecPortfolioView error={null} hasNextPage={false} isFetchingNextPage={false} isLoading={false} onMore={() => undefined} pages={[first, second]} />);

        expect(screen.getByText("13F coverage is incomplete for this quarter. Some reported positions may be missing.")).toBeInTheDocument();

        expect(screen.getAllByText(latest)).toHaveLength(1);

        expect(screen.queryByText(/reported no positions|through /)).toBeNull();

        expect(within(screen.getByTestId("v2-meta-line")).queryByText("Complete")).toBeNull();
    });

    it("a complete empty portfolio keeps its date without a missing-data warning", () => {
        const coverage: V2MetaCoverage = { latest_processed_filing_date: "2026-11-25", state: "complete" };

        render(<SecPortfolioView error={null} hasNextPage={false} isFetchingNextPage={false} isLoading={false} onMore={() => undefined} pages={[{ ...V2_FILER_HOLDINGS, data: [], meta: { coverage } }]} />);

        expect(screen.getByText("The manager reported no positions for this quarter.")).toBeInTheDocument();

        expect(screen.getByText(latest)).toBeInTheDocument();

        expect(screen.queryByText(/Some reported positions may be missing/)).toBeNull();
    });
});
