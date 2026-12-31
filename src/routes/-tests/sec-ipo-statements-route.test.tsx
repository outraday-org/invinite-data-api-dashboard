// @vitest-environment jsdom
import type { ReactNode } from "react";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { V2_IPOS } from "@/lib/sec/v2-fixtures";

const mocks = vi.hoisted(() => ({
    component: (): ReactNode => null,
    navigate: vi.fn(),
    search: { form: "8-K" },
    useIpo: vi.fn(),
    useIpoFinancials: vi.fn(),
    useV2Filer: vi.fn(),
    useV2IposInfinite: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: { component: () => ReactNode }) => {
        mocks.component = options.component;

        return { useNavigate: () => mocks.navigate, useParams: () => ({ cik: "0002156369" }), useSearch: () => mocks.search };
    },
    Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

vi.mock("@/lib/api/queries", () => ({
    useFilerHoldingChangesInfinite: () => ({}),
    useFilerHoldingsInfinite: () => ({}),
    useIpo: mocks.useIpo,
    useIpoFinancials: mocks.useIpoFinancials,
    useV2Filer: mocks.useV2Filer,
    useV2FilingsInfinite: () => ({ data: { pages: [{ meta: { form_facet: [] } }] } }),
    useV2IposInfinite: mocks.useV2IposInfinite,
    useV2OfferingsInfinite: () => ({}),
}));

vi.mock("@/lib/recents", () => ({ recentFiler: () => null, useRecordRecent: () => undefined }));

vi.mock("@/components/people/insider-profile-banner", () => ({ InsiderProfileBanner: () => null }));

vi.mock("@/components/sec/sec-filer-views", () => ({
    SecFilerHeader: () => <h1>Other SEC filer</h1>,
    SecFilingsView: () => <p>Filtered filings</p>,
    SecFundView: () => null,
    SecLifecycleView: () => <p>No lifecycle evidence</p>,
    SecPortfolioView: () => null,
    SecPrivateOfferingsView: () => null,
}));

vi.mock("@/components/sec/sec-source-panel", () => ({ SecSourceDialog: () => null }));

// Import the actual route after registering its framework/transport mocks.
await import("@/routes/sec/$cik");

afterEach(() => {
    cleanup();

    vi.clearAllMocks();
});

it("offers an exact issuer's IPO statements even with phase other, no lifecycle and a non-registration form filter", () => {
    mocks.useIpo.mockReturnValue({ data: null, error: null, isLoading: false });

    mocks.useV2Filer.mockReturnValue({ data: { cik: "0002156369", lifecycle: null, phase: "other" }, error: null, isLoading: false });

    mocks.useV2IposInfinite.mockReturnValue({ data: { pages: [{ ...V2_IPOS, data: [V2_IPOS.data[0]] }] }, error: null, hasNextPage: false, isLoading: false });

    render(<mocks.component />);

    expect(screen.getByText("No lifecycle evidence")).toBeInTheDocument();

    expect(screen.getByText("Filtered filings")).toBeInTheDocument();

    expect(mocks.useV2IposInfinite).toHaveBeenLastCalledWith({ company: "2156369", limit: 50 }, { automaticRefresh: false, enabled: true });

    expect(mocks.useIpoFinancials).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /View registration statements/ }));

    const navigation = mocks.navigate.mock.lastCall?.[0];

    expect(navigation.search({ form: "8-K" })).toEqual({ form: "8-K", ipo: V2_IPOS.data[0].ipo_id });

    expect(navigation).toMatchObject({ replace: true, resetScroll: false });
});
