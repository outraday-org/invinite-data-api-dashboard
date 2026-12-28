// @vitest-environment jsdom
import type * as React from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BulkExportsResponse } from "@/lib/api/types";
import type { ScreenField } from "@/lib/screen/screen-state";

import { BULK_EXPORT_POLL_MS, refetchWhileExportsOpen, useBulkExport, useBulkExportsInfinite, useBulkFilesInfinite } from "@/lib/api/queries";
import { getMe, getV2Datasets } from "@/lib/api/server-functions";
import { createBulkExport, getBulkExport, getBulkExportDownload, getBulkExports, getBulkFileDownload, getBulkFiles } from "@/lib/api/server-functions-bulk";
import { getScreenFieldPage } from "@/lib/api/server-functions-screen";
import { BULK_DOWNLOADS_GUIDE_URL } from "@/lib/public-hosts";
import {
    BULK_EXPORT_EXPIRED,
    BULK_EXPORT_FAILED,
    BULK_EXPORT_METRICS_EXPIRED_OLD,
    BULK_EXPORT_METRICS_EXPIRED_RECENT,
    BULK_EXPORT_METRICS_READY,
    BULK_EXPORT_METRICS_UPDATE_CHANGED,
    BULK_EXPORT_METRICS_UPDATE_EMPTY,
    BULK_EXPORT_METRICS_UPDATE_REMOVAL_ONLY,
    BULK_EXPORT_QUEUED,
    BULK_EXPORT_READY,
    BULK_EXPORT_READY_NPORT,
    BULK_FILE_PARSED,
    BULK_FILES_PAGE,
    BULK_SIGNED_URL,
    bulkDownload,
    bulkExportCreated,
    bulkExportsPage,
} from "@/lib/sec/bulk-fixtures";
import { useApiKeyStore } from "@/lib/stores/api-key-store";
import { BulkExportDownloadButton } from "@/routes/sec/-components/bulk-download-button";
import { BulkExportsTab } from "@/routes/sec/-components/bulk-exports-tab";
import { BulkExportsView } from "@/routes/sec/-components/bulk-exports-view";
import { BulkFilesView } from "@/routes/sec/-components/bulk-files-view";
import { Route } from "@/routes/sec/datasets";

const route = vi.hoisted(() => ({ navigate: vi.fn(), search: {} as Record<string, unknown> }));

vi.mock("@tanstack/react-router", () => ({
    createFileRoute: () => (options: Record<string, unknown>) => ({ options, useNavigate: () => route.navigate, useSearch: () => route.search }),
    Link: ({ children, params, to }: { children: React.ReactNode; params?: Record<string, string>; to: string }) => (
        <a href={Object.entries(params ?? {}).reduce((path, [key, value]) => path.replace(`$${key}`, value), to)}>{children}</a>
    ),
}));

vi.mock("@/lib/api/server-functions-bulk", () => ({
    createBulkExport: vi.fn(),
    getBulkExport: vi.fn(),
    getBulkExportDownload: vi.fn(),
    getBulkExports: vi.fn(),
    getBulkFileDownload: vi.fn(),
    getBulkFiles: vi.fn(),
}));

vi.mock("@/lib/api/server-functions-screen", () => ({
    getScreenFieldPage: vi.fn(),
}));

vi.mock("@/lib/api/server-functions", () => ({ getMe: vi.fn(), getV2Datasets: vi.fn() }));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const SCREEN_FIELDS: Array<ScreenField> = [
    {
        default_basis: "ttm",
        key: "is_total_revenue",
        kind: "flow",
        label: "Total revenue",
        operators: ["gt", "gte", "lt", "lte"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm", "annual", "quarterly"],
        time_basis: "financial_period",
        unit: "usd",
        value_type: "number",
    },
    {
        default_basis: "ttm",
        key: "ratio_net_margin_pct",
        kind: "ratio",
        label: "Net margin %",
        operators: ["gt", "gte", "lt", "lte"],
        projectable: true,
        sortable: true,
        supported_bases: ["ttm", "annual", "quarterly"],
        time_basis: "financial_period",
        unit: "percent",
        value_type: "number",
    },
];

let client: QueryClient;

const wrap = (node: React.ReactNode) => <QueryClientProvider client={client}>{node}</QueryClientProvider>;

function wrapper({ children }: { children: React.ReactNode }) {
    return wrap(children);
}

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    route.search = {};

    route.navigate.mockReset();

    vi.mocked(toast.error).mockReset();

    vi.mocked(toast.success).mockReset();

    for (const fn of [getMe, getV2Datasets, getBulkFiles, getBulkExports, getBulkExport, getBulkFileDownload, getBulkExportDownload, createBulkExport, getScreenFieldPage]) vi.mocked(fn).mockReset();

    vi.mocked(getScreenFieldPage).mockResolvedValue({ data: SCREEN_FIELDS, has_more: false, meta: {}, next_cursor: null });

    useApiKeyStore.setState({ apiKey: "test-key", apiKeyUpdatedAt: 0, hasHydrated: true });
});

afterEach(() => {
    cleanup();

    vi.restoreAllMocks();
});

const Page = Route.options.component as React.ComponentType;

const filesView = (patch: Partial<React.ComponentProps<typeof BulkFilesView>> = {}) => (
    <BulkFilesView
        error={null}
        hasNextPage={false}
        isFetchingNextPage={false}
        isLoading={false}
        onChange={vi.fn()}
        onLoadMore={vi.fn()}
        pages={[BULK_FILES_PAGE]}
        search={{}}
        {...patch}
    />
);

/** The search a navigation wrote (`navigate({ replace, resetScroll, search: prev => next })`). */
function writtenSearch(call: number) {
    const options = route.navigate.mock.calls[call][0] as { replace: boolean; resetScroll: boolean; search: (prev: Record<string, unknown>) => Record<string, unknown> };

    expect(options).toMatchObject({ replace: true, resetScroll: false });

    return options.search(route.search);
}

describe("/sec/datasets · open to every plan (no Enterprise-only gate)", () => {
    it("renders Files, Exports and Releases tabs directly without any Enterprise notice or /v1/me gate", async () => {
        vi.mocked(getBulkFiles).mockResolvedValue(BULK_FILES_PAGE);

        render(wrap(<Page />));

        expect(await screen.findByText("2026q3 · Jul 1, 2026 – Sep 30, 2026")).toBeInTheDocument();

        expect(screen.getByRole("tab", { name: "Files" })).toBeInTheDocument();

        expect(screen.getByRole("tab", { name: "Exports" })).toBeInTheDocument();

        expect(screen.getByRole("tab", { name: "Releases" })).toBeInTheDocument();

        expect(document.body.textContent).not.toMatch(/Enterprise plan|15 minutes|0 credits|7 days/i);

        expect(getMe).not.toHaveBeenCalled();

        expect(getBulkFiles).toHaveBeenCalledTimes(1);

        expect(getBulkExports).not.toHaveBeenCalled();

        expect(getV2Datasets).not.toHaveBeenCalled();
    });

    it("shows an API 403 as the API's own answer rather than a client-side plan gate", async () => {
        vi.mocked(getBulkFiles).mockRejectedValue({
            body: { code: "forbidden", detail: "Access denied for this key", status: 403 },
            code: "forbidden",
            message: "Access denied for this key",
            status: 403,
        });

        render(wrap(<Page />));

        expect(await screen.findByText("Access denied for this key")).toBeInTheDocument();
    });

    it("asks the open tab only, with the filters of the URL", async () => {
        vi.mocked(getBulkFiles).mockResolvedValue(BULK_FILES_PAGE);

        route.search = { dataset: "f13", format: "zip", kind: "parsed", superseded: true };

        render(wrap(<Page />));

        expect(await screen.findByText("2026q3 · Jul 1, 2026 – Sep 30, 2026")).toBeInTheDocument();

        expect(vi.mocked(getBulkFiles).mock.calls[0][0]).toEqual({ data: { apiKey: "test-key", cursor: undefined, dataset: "f13", format: undefined, includeSuperseded: true, kind: "parsed", limit: 100, releasedFrom: undefined, releasedTo: undefined } });

        expect(getBulkExports).not.toHaveBeenCalled();

        expect(getV2Datasets).not.toHaveBeenCalled();
    });

    it("a deep link ?export=bx_… without tab=exports opens the Exports tab and renders BulkExportDetail", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([BULK_EXPORT_READY]));

        vi.mocked(getBulkExport).mockResolvedValue(BULK_EXPORT_READY);

        route.search = { export: BULK_EXPORT_READY.export_id };

        render(wrap(<Page />));

        const detail = await screen.findByRole("region", { name: "Export detail" });

        expect(await within(detail).findByText(BULK_EXPORT_READY.export_id)).toBeInTheDocument();

        expect(within(detail).getByText(BULK_EXPORT_READY.sha256!)).toBeInTheDocument();

        expect(within(detail).getByRole("button", { name: `Download ${BULK_EXPORT_READY.filename} (21 credits)` })).toBeInTheDocument();

        expect(getBulkExport).toHaveBeenCalledWith({ data: { apiKey: "test-key", exportId: BULK_EXPORT_READY.export_id } });

        expect(getBulkFiles).not.toHaveBeenCalled();
    });
});

describe("/sec/datasets · tab navigation after export prefill", () => {
    it.each([
        { exportDataset: "metrics" },
        { columns: "is_total_revenue,ratio_net_margin_pct@annual" },
        { basis: "ttm", columns: "is_total_revenue,ratio_net_margin_pct@annual", exportDataset: "metrics", tab: "exports" },
    ])("lets Files and Releases override export prefill and preserves it on return: %j", async (prefill) => {
        vi.mocked(getBulkFiles).mockResolvedValue(BULK_FILES_PAGE);

        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([]));

        vi.mocked(getV2Datasets).mockResolvedValue({ data: [], has_more: false, meta: {}, next_cursor: null });

        route.search = prefill;

        const { rerender } = render(wrap(<Page />));

        expect(screen.getByRole("tab", { name: "Exports" })).toHaveAttribute("aria-selected", "true");

        await waitFor(() => expect(getBulkExports).toHaveBeenCalledTimes(1));

        expect(getBulkFiles).not.toHaveBeenCalled();

        expect(getV2Datasets).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("tab", { name: "Files" }));

        route.search = writtenSearch(0);

        rerender(wrap(<Page />));

        expect(screen.getByRole("tab", { name: "Files" })).toHaveAttribute("aria-selected", "true");

        expect(await screen.findByText("2026q3 · Jul 1, 2026 – Sep 30, 2026")).toBeInTheDocument();

        expect(getBulkFiles).toHaveBeenCalledTimes(1);

        expect(getBulkExports).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("tab", { name: "Releases" }));

        route.search = writtenSearch(1);

        rerender(wrap(<Page />));

        expect(screen.getByRole("tab", { name: "Releases" })).toHaveAttribute("aria-selected", "true");

        await waitFor(() => expect(getV2Datasets).toHaveBeenCalledTimes(1));

        expect(getBulkFiles).toHaveBeenCalledTimes(1);

        expect(getBulkExports).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("tab", { name: "Exports" }));

        route.search = writtenSearch(2);

        rerender(wrap(<Page />));

        expect(screen.getByRole("tab", { name: "Exports" })).toHaveAttribute("aria-selected", "true");

        expect(route.search).toMatchObject({ ...prefill, tab: "exports" });

        if (prefill.columns) {
            expect(await screen.findByRole("button", { name: "Net margin % period" })).toHaveTextContent("Annual");
        }
    });
});

describe("/sec/datasets · Files", () => {
    it("the filters and the tab write the URL in place; a kind change drops a format it lacks", async () => {
        vi.mocked(getBulkFiles).mockResolvedValue(BULK_FILES_PAGE);

        route.search = { format: "parquet" };

        render(wrap(<Page />));

        await screen.findByText("2026q3 · Jul 1, 2026 – Sep 30, 2026");

        fireEvent.click(screen.getByRole("button", { name: "Kind" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Raw SEC file" }));

        expect(writtenSearch(0)).toEqual({ format: undefined, kind: "raw" });

        fireEvent.click(screen.getByRole("button", { name: "Data set" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Form N-PORT (fund holdings)" }));

        expect(writtenSearch(1)).toMatchObject({ dataset: "nport" });

        fireEvent.change(screen.getByLabelText("Released from"), { target: { value: "2026-01-01" } });

        fireEvent.blur(screen.getByLabelText("Released from"));

        expect(writtenSearch(2)).toMatchObject({ from: "2026-01-01" });

        fireEvent.click(screen.getByRole("button", { name: "Show superseded" }));

        expect(writtenSearch(3)).toMatchObject({ superseded: true });

        fireEvent.mouseDown(screen.getByRole("tab", { name: "Exports" }));

        fireEvent.click(screen.getByRole("tab", { name: "Exports" }));

        await waitFor(() => expect(route.navigate.mock.calls.length).toBeGreaterThan(4));

        expect(writtenSearch(route.navigate.mock.calls.length - 1)).toMatchObject({ tab: "exports" });
    });

    it("the validated URL: unknown values fall back, prefill and export ids are kept", () => {
        const parse = (Route.options.validateSearch as { parse: (input: Record<string, unknown>) => Record<string, unknown> }).parse;

        expect(parse({ basis: "annual", columns: "is_total_revenue,ratio_net_margin_pct@ttm", dataset: "f13", export: "bx_01JDXR2A4B6C8D0E2F4G6H8J0K", exportDataset: "metrics", format: "csv_gz", from: "2026-01-01", kind: "parsed", superseded: true, tab: "exports" }))
            .toEqual({ basis: "annual", columns: "is_total_revenue,ratio_net_margin_pct@ttm", dataset: "f13", export: "bx_01JDXR2A4B6C8D0E2F4G6H8J0K", exportDataset: "metrics", format: "csv_gz", from: "2026-01-01", kind: "parsed", superseded: true, tab: "exports" });

        expect(parse({ dataset: "xbrl", export: "../x", format: "exe", kind: "cooked", tab: "everything", to: "2026-13-45" })).toEqual({});
    });

    it("names the credit price on each Download button and never claims 'free' for a paid file", () => {
        render(wrap(filesView()));

        const parsed = screen.getByText("2026q3 · Jul 1, 2026 – Sep 30, 2026").closest("tr")!;

        expect(within(parsed).getByText("Parsed · CSV.gz")).toBeInTheDocument();

        expect(within(parsed).getByRole("button", { name: "Download sec-f13-2026q3.csv.gz (49 credits)" })).toHaveTextContent("Download · 49 credits");
    });
});

describe("Download (both tabs) and credential redaction", () => {
    it("asks the download operation on click only, hands the URL to one anchor, and keeps it out of cache/DOM/toasts", async () => {
        vi.mocked(getBulkFileDownload).mockResolvedValue(bulkDownload());

        const clicked: Array<{ download: string; href: string }> = [];

        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            clicked.push({ download: this.download, href: this.href });
        });

        render(wrap(filesView({ pages: [{ ...BULK_FILES_PAGE, data: [BULK_FILE_PARSED] }] })));

        expect(getBulkFileDownload).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Download sec-f13-2026q3.csv.gz (49 credits)" }));

        await waitFor(() => expect(clicked).toHaveLength(1));

        expect(getBulkFileDownload).toHaveBeenCalledWith({ data: { apiKey: "test-key", fileId: BULK_FILE_PARSED.file_id } });

        expect(clicked[0]).toEqual({ download: "sec-f13-2026q3.csv.gz", href: BULK_SIGNED_URL });

        expect(document.body.innerHTML).not.toContain("X-Amz-Signature");

        await waitFor(() => expect(client.getMutationCache().getAll()).toHaveLength(0));

        expect(JSON.stringify(client.getQueryCache().getAll().map(query => query.state.data))).not.toContain("X-Amz-Signature");

        expect(toast.error).not.toHaveBeenCalled();
    });

    it("shows Preparing… while pending; a 429 toasts the daily cap and its reset once", async () => {
        let refuse: (reason: unknown) => void = () => undefined;

        vi.mocked(getBulkFileDownload).mockReturnValue(new Promise((_resolve, reject) => {
            refuse = reject;
        }));

        render(wrap(filesView({ pages: [{ ...BULK_FILES_PAGE, data: [BULK_FILE_PARSED] }] })));

        fireEvent.click(screen.getByRole("button", { name: "Download sec-f13-2026q3.csv.gz (49 credits)" }));

        expect(await screen.findByText("Preparing…")).toBeInTheDocument();

        act(() => {
            refuse({
                body: {
                    error: "rate_limited",
                    extensions: { limit: "bulk_downloads_per_day" },
                    message: "The daily bulk download limit (500 download URLs per UTC day) is reached",
                },
                code: "rate_limited",
                message: "The daily bulk download limit (500 download URLs per UTC day) is reached",
                status: 429,
            });
        });

        await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));

        const [title, options] = vi.mocked(toast.error).mock.calls[0] as [string, { description: string }];

        expect(title).toBe("Download refused");

        expect(options.description).toMatch(/^The daily bulk download limit \(500 download URLs per UTC day\) is reached\. It resets at 00:00 UTC, in \d+ (h \d+ )?min\.$/);
    });
});

describe("export download spending ceilings", () => {
    it("requires fresh approval after an unmount loses the earlier ceiling; cancel sends no request", async () => {
        vi.mocked(getBulkExportDownload).mockResolvedValue(bulkDownload());

        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

        const { unmount } = render(wrap(<BulkExportDownloadButton approvedMaxCredits={100} credits={250} exportId={BULK_EXPORT_READY.export_id} filename="export.csv" />));

        unmount();

        render(wrap(<BulkExportDownloadButton credits={250} exportId={BULK_EXPORT_READY.export_id} filename="export.csv" />));

        fireEvent.click(screen.getByRole("button", { name: "Download export.csv (250 credits)" }));

        expect(getBulkExportDownload).not.toHaveBeenCalled();

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));

        expect(getBulkExportDownload).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Download export.csv (250 credits)" }));

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve and download (250 credits)" }));

        await waitFor(() => expect(getBulkExportDownload).toHaveBeenCalledWith({ data: { apiKey: "test-key", exportId: BULK_EXPORT_READY.export_id, maxCredits: 250 } }));
    });

    it("sends the prior approved ceiling on a download within its quote", async () => {
        vi.mocked(getBulkExportDownload).mockResolvedValue(bulkDownload());

        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

        render(wrap(<BulkExportDownloadButton approvedMaxCredits={100} credits={21} exportId={BULK_EXPORT_READY.export_id} filename="export.csv" />));

        fireEvent.click(screen.getByRole("button", { name: "Download export.csv (21 credits)" }));

        await waitFor(() => expect(getBulkExportDownload).toHaveBeenCalledWith({ data: { apiKey: "test-key", exportId: BULK_EXPORT_READY.export_id, maxCredits: 100 } }));
    });

    it("does not raise a pending approval when polling raises the quote, and discards it on key switch", async () => {
        vi.mocked(getBulkExportDownload).mockRejectedValue(new Error("quote exceeds the approved ceiling"));

        const { rerender } = render(wrap(<BulkExportDownloadButton credits={5} exportId={BULK_EXPORT_READY.export_id} filename="export.csv" />));

        fireEvent.click(screen.getByRole("button", { name: "Download export.csv (5 credits)" }));

        expect(getBulkExportDownload).not.toHaveBeenCalled();

        await screen.findByRole("alertdialog");

        rerender(wrap(<BulkExportDownloadButton credits={50} exportId={BULK_EXPORT_READY.export_id} filename="export.csv" />));

        fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Approve and download (5 credits)" }));

        await waitFor(() => expect(getBulkExportDownload).toHaveBeenCalledWith({ data: { apiKey: "test-key", exportId: BULK_EXPORT_READY.export_id, maxCredits: 5 } }));

        await waitFor(() => expect(toast.error).toHaveBeenCalled());

        fireEvent.click(screen.getByRole("button", { name: "Download export.csv (50 credits)" }));

        await screen.findByRole("alertdialog");

        act(() => useApiKeyStore.setState({ apiKey: "another-key", apiKeyUpdatedAt: 1 }));

        expect(screen.queryByRole("alertdialog")).toBeNull();

        expect(getBulkExportDownload).toHaveBeenCalledTimes(1);
    });

    it("drops an earlier create approval when another key sees the same export id", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([BULK_EXPORT_METRICS_READY]));

        vi.mocked(createBulkExport).mockResolvedValue(bulkExportCreated({ ...BULK_EXPORT_METRICS_READY, status: "queued" }, false));

        render(wrap(<BulkExportsTab enabled onClose={vi.fn()} onOpen={vi.fn()} openExportId={undefined} prefill={{ columns: "is_total_revenue", dataset: "metrics" }} />));

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Approve up to 100 credits/ }));

        await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("queued"), expect.anything()));

        act(() => useApiKeyStore.setState({ apiKey: "another-key", apiKeyUpdatedAt: 1 }));

        await waitFor(() => expect(getBulkExports).toHaveBeenCalledTimes(3));

        fireEvent.click(await screen.findByRole("button", { name: "Download invinite-metrics-latest.csv (11 credits)" }));

        expect(getBulkExportDownload).not.toHaveBeenCalled();

        expect(await screen.findByRole("alertdialog", { name: "Approve export download" })).toBeInTheDocument();
    });

    it("never auto-downloads a create response after its API key changed", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([]));

        let finish: (value: ReturnType<typeof bulkExportCreated>) => void = () => undefined;

        vi.mocked(createBulkExport).mockReturnValue(new Promise((resolve) => {
            finish = resolve;
        }));

        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

        render(wrap(<BulkExportsTab enabled onClose={vi.fn()} onOpen={vi.fn()} openExportId={undefined} prefill={{ columns: "is_total_revenue", dataset: "metrics" }} />));

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Approve up to 100 credits/ }));

        await waitFor(() => expect(createBulkExport).toHaveBeenCalledTimes(1));

        act(() => useApiKeyStore.setState({ apiKey: "another-key", apiKeyUpdatedAt: 1 }));

        await act(async () => {
            finish(bulkExportCreated(BULK_EXPORT_METRICS_READY, true));

            await Promise.resolve();
        });

        expect(click).not.toHaveBeenCalled();

        expect(toast.success).not.toHaveBeenCalled();
    });
});

describe("/sec/datasets · Exports (Metrics, approval, over-ceiling, updates, SEC)", () => {
    it("cancel on credit-limit approval sends NO createBulkExport request", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([]));

        render(wrap(
            <BulkExportsTab
                enabled
                onClose={vi.fn()}
                onOpen={vi.fn()}
                openExportId={undefined}
                prefill={{ basis: "ttm", columns: "is_total_revenue,ratio_net_margin_pct@annual", dataset: "metrics" }}
            />,
        ));

        expect(await screen.findByTestId("metrics-credit-estimate")).toHaveTextContent("11 credits");

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        const dialog = await screen.findByRole("alertdialog");

        expect(within(dialog).getByText(/Approve credit limit before creating export/)).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

        expect(createBulkExport).not.toHaveBeenCalled();
    });

    it("immediate-ready metrics export within ceiling strips nested download.url before mutation cache and downloads", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([]));

        vi.mocked(createBulkExport).mockResolvedValue(bulkExportCreated(BULK_EXPORT_METRICS_READY, true));

        const clicked: Array<{ download: string; href: string }> = [];

        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            clicked.push({ download: this.download, href: this.href });
        });

        render(wrap(
            <BulkExportsTab
                enabled
                onClose={vi.fn()}
                onOpen={vi.fn()}
                openExportId={undefined}
                prefill={{ basis: "ttm", columns: "is_total_revenue,ratio_net_margin_pct@annual", dataset: "metrics" }}
            />,
        ));

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        const dialog = await screen.findByRole("alertdialog");

        fireEvent.click(within(dialog).getByRole("button", { name: /Approve up to 100 credits/ }));

        await waitFor(() => expect(clicked).toHaveLength(1));

        expect(clicked[0]).toEqual({ download: BULK_EXPORT_METRICS_READY.filename, href: BULK_SIGNED_URL });

        expect(vi.mocked(createBulkExport).mock.calls[0][0]).toMatchObject({
            data: {
                body: {
                    basis: "ttm",
                    columns: ["is_total_revenue", "ratio_net_margin_pct@annual"],
                    dataset: "metrics",
                    format: "csv",
                    max_credits: 100,
                },
            },
        });

        // Nested signed URL must NEVER remain in the mutation cache or DOM.
        const cachedMutations = JSON.stringify(client.getMutationCache().getAll().map(m => m.state.data));

        expect(cachedMutations).not.toContain("X-Amz-Signature");

        expect(cachedMutations).toContain("[redacted]");

        expect(document.body.innerHTML).not.toContain("X-Amz-Signature");
    });

    it("over-ceiling ready export shows actual quote and requires fresh approval; cancel sends no download request", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([]));

        const expensive = { ...BULK_EXPORT_METRICS_READY, credits: 250 };

        vi.mocked(createBulkExport).mockResolvedValue(bulkExportCreated(expensive, false));

        vi.mocked(getBulkExportDownload).mockResolvedValue({ ...bulkDownload(), filename: expensive.filename! });

        render(wrap(
            <BulkExportsTab
                enabled
                onClose={vi.fn()}
                onOpen={vi.fn()}
                openExportId={undefined}
                prefill={{ basis: "ttm", columns: "is_total_revenue", dataset: "metrics" }}
            />,
        ));

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Approve up to 100 credits/ }));

        const quoteDialog = await screen.findByRole("alertdialog");

        expect(within(quoteDialog).getByText(/exceeds your earlier limit of 100 credits/i)).toBeInTheDocument();

        expect(within(quoteDialog).getByRole("button", { name: "Approve and download (250 credits)" })).toBeInTheDocument();

        expect(within(quoteDialog).getByText(/Nothing has been charged yet/)).toBeInTheDocument();

        fireEvent.click(within(quoteDialog).getByRole("button", { name: "Cancel" }));

        expect(getBulkExportDownload).not.toHaveBeenCalled();
    });

    it("update base rows: ready & expired <= 60d enabled, > 60d disabled; update rows show 'Update of <id>' and distinct empty vs removal-only text", () => {
        const now = new Date("2026-12-27T12:00:00Z");

        const onRequestUpdate = vi.fn();

        render(wrap(
            <BulkExportsView
                error={null}
                hasNextPage={false}
                isFetchingNextPage={false}
                isLoading={false}
                now={now}
                onLoadMore={vi.fn()}
                onOpen={vi.fn()}
                onRequestUpdate={onRequestUpdate}
                pages={[bulkExportsPage([
                    BULK_EXPORT_METRICS_READY,
                    BULK_EXPORT_METRICS_EXPIRED_RECENT,
                    BULK_EXPORT_METRICS_EXPIRED_OLD,
                    BULK_EXPORT_METRICS_UPDATE_EMPTY,
                    BULK_EXPORT_METRICS_UPDATE_REMOVAL_ONLY,
                    BULK_EXPORT_METRICS_UPDATE_CHANGED,
                ])]}
            />,
        ));

        const rows = screen.getAllByRole("row").slice(1);

        // Ready latest metrics (<= 60d): enabled
        expect(within(rows[0]).getByRole("button", { name: "Get changes since this export" })).toBeEnabled();

        // Expired latest metrics (<= 60d): enabled
        expect(within(rows[1]).getByRole("button", { name: "Get changes since this export" })).toBeEnabled();

        // Expired latest metrics (> 60d): disabled
        expect(within(rows[2]).getByRole("button", { name: "Get changes since this export" })).toBeDisabled();

        // Empty update: "No changes, 0 credits"
        expect(within(rows[3]).getByText(`Update of ${BULK_EXPORT_METRICS_READY.export_id}`)).toBeInTheDocument();

        expect(within(rows[3]).getByTestId("update-counts")).toHaveTextContent("No changes, 0 credits");

        // Removal-only update: NEVER merged into "No changes"
        expect(within(rows[4]).getByTestId("update-counts")).toHaveTextContent("0 changed, 3 removed (0 credits)");

        expect(within(rows[4]).getByTestId("update-counts")).not.toHaveTextContent("No changes");

        // Changed + removed update
        expect(within(rows[5]).getByTestId("update-counts")).toHaveTextContent("12 changed, 1 removed · 5 credits");
    });

    it("update dialog links the guide, requires positive max_credits, and sends update_of on approval", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([BULK_EXPORT_METRICS_READY]));

        vi.mocked(createBulkExport).mockResolvedValue(bulkExportCreated(BULK_EXPORT_METRICS_UPDATE_CHANGED, true));

        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

        render(wrap(<BulkExportsTab enabled onClose={vi.fn()} onOpen={vi.fn()} openExportId={undefined} />));

        const btn = await screen.findByRole("button", { name: "Get changes since this export" });

        fireEvent.click(btn);

        const dialog = await screen.findByRole("alertdialog");

        expect(within(dialog).getByRole("link", { name: "Keep your file current guide" })).toHaveAttribute("href", BULK_DOWNLOADS_GUIDE_URL);

        expect(within(dialog).getByText(/only the rows that changed/i)).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole("button", { name: /Approve update/ }));

        await waitFor(() => expect(createBulkExport).toHaveBeenCalledTimes(1));

        expect(vi.mocked(createBulkExport).mock.calls[0][0]).toMatchObject({
            data: {
                body: {
                    dataset: "metrics",
                    format: "csv",
                    max_credits: 100,
                    update_of: BULK_EXPORT_METRICS_READY.export_id,
                },
            },
        });
    });

    it("SEC export: switches dataset, shows N-PORT scope, maps 400 param to field, and reuses Idempotency-Key on retry", async () => {
        vi.mocked(getBulkExports).mockResolvedValue(bulkExportsPage([]));

        vi.mocked(createBulkExport)
            .mockRejectedValueOnce(new Error("network down"))
            .mockResolvedValueOnce(bulkExportCreated(BULK_EXPORT_QUEUED, false));

        render(wrap(<BulkExportsTab enabled onClose={vi.fn()} onOpen={vi.fn()} openExportId={undefined} />));

        fireEvent.click(screen.getByRole("button", { name: "Data set" }));

        fireEvent.click(await screen.findByRole("menuitemradio", { name: "Form N-PORT (fund holdings)" }));

        expect(screen.getByTestId("nport-scope-note")).toHaveTextContent("N-PORT exports cover listed funds in full");

        fireEvent.change(screen.getByLabelText("Filer CIKs"), { target: { value: "102909" } });

        fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-01-01" } });

        fireEvent.blur(screen.getByLabelText("From"));

        fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-06-30" } });

        fireEvent.blur(screen.getByLabelText("To"));

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Approve up to 100 credits/ }));

        await waitFor(() => expect(createBulkExport).toHaveBeenCalledTimes(1));

        fireEvent.click(screen.getByRole("button", { name: "Create export" }));

        fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Approve up to 100 credits/ }));

        await waitFor(() => expect(createBulkExport).toHaveBeenCalledTimes(2));

        const keys = vi.mocked(createBulkExport).mock.calls.map(([input]) => (input as { data: { idempotencyKey: string } }).data.idempotencyKey);

        expect(keys[1]).toBe(keys[0]);
    });

    it("rows: status with meaning, coverage sentences; Download only while ready, never for expired", () => {
        render(wrap(<BulkExportsView error={null} hasNextPage={false} isFetchingNextPage={false} isLoading={false} onLoadMore={vi.fn()} onOpen={vi.fn()} pages={[bulkExportsPage([BULK_EXPORT_QUEUED, BULK_EXPORT_READY, BULK_EXPORT_READY_NPORT, BULK_EXPORT_EXPIRED, BULK_EXPORT_FAILED])]} />));

        const rows = screen.getAllByRole("row").slice(1);

        expect(within(rows[0]).getByLabelText("Status Queued")).toBeInTheDocument();

        expect(within(rows[0]).queryByRole("button", { name: /^Download/ })).toBeNull();

        expect(within(rows[1]).getByRole("button", { name: `Download ${BULK_EXPORT_READY.filename} (21 credits)` })).toBeInTheDocument();

        expect(within(rows[1]).getByText("Older periods are available as raw SEC zips on the Files tab.")).toBeInTheDocument();

        expect(within(rows[1]).getByRole("link", { name: "320193" })).toHaveAttribute("href", "/sec/320193");

        expect(within(rows[2]).getByText(/N-PORT exports cover listed funds in full/)).toBeInTheDocument();

        expect(within(rows[3]).getByLabelText("Status Expired")).toBeInTheDocument();

        expect(within(rows[3]).queryByRole("button", { name: /^Download/ })).toBeNull();

        expect(within(rows[4]).getByLabelText("Status Failed: scratch_full")).toBeInTheDocument();
    });
});

describe("polling of the exports list", () => {
    const page = (status: "queued" | "ready"): BulkExportsResponse => bulkExportsPage([{ ...BULK_EXPORT_QUEUED, status }]);

    it("every 5 s while a loaded export is queued / running, never once all settled", () => {
        expect(refetchWhileExportsOpen({ state: { data: { pageParams: [null], pages: [page("queued")] } } })).toBe(BULK_EXPORT_POLL_MS);

        expect(refetchWhileExportsOpen({ state: { data: { pageParams: [null], pages: [bulkExportsPage([{ ...BULK_EXPORT_QUEUED, status: "running" }])] } } })).toBe(BULK_EXPORT_POLL_MS);

        expect(refetchWhileExportsOpen({ state: { data: { pageParams: [null], pages: [page("ready")] } } })).toBe(false);

        expect(refetchWhileExportsOpen({ state: {} })).toBe(false);
    });

    it("the hook asks again while queued and stops once ready (fake timers)", async () => {
        vi.useFakeTimers();

        try {
            vi.mocked(getBulkExports).mockResolvedValueOnce(page("queued")).mockResolvedValue(page("ready"));

            const { result } = renderHook(() => useBulkExportsInfinite(true), { wrapper });

            await vi.waitFor(() => expect(result.current.data?.pages[0].data[0].status).toBe("queued"));

            await act(async () => {
                await vi.advanceTimersByTimeAsync(BULK_EXPORT_POLL_MS);
            });

            await vi.waitFor(() => expect(result.current.data?.pages[0].data[0].status).toBe("ready"));

            expect(getBulkExports).toHaveBeenCalledTimes(2);
        }
        finally {
            vi.useRealTimers();
        }
    });

    it("useBulkExport polls while queued and stops once ready (fake timers)", async () => {
        vi.useFakeTimers();

        try {
            vi.mocked(getBulkExport).mockResolvedValueOnce(BULK_EXPORT_QUEUED).mockResolvedValue(BULK_EXPORT_READY);

            const { result } = renderHook(() => useBulkExport(BULK_EXPORT_QUEUED.export_id, true), { wrapper });

            await vi.waitFor(() => expect(result.current.data?.status).toBe("queued"));

            await act(async () => {
                await vi.advanceTimersByTimeAsync(BULK_EXPORT_POLL_MS);
            });

            await vi.waitFor(() => expect(result.current.data?.status).toBe("ready"));

            expect(getBulkExport).toHaveBeenCalledTimes(2);
        }
        finally {
            vi.useRealTimers();
        }
    });

    it("a filter change starts at page 1: the cursor is never in the key", async () => {
        vi.mocked(getBulkFiles).mockResolvedValue(BULK_FILES_PAGE);

        const { rerender, result } = renderHook(({ dataset }: { dataset: "f13" | "nport" }) => useBulkFilesInfinite({ dataset }, true), { initialProps: { dataset: "f13" as "f13" | "nport" }, wrapper });

        await waitFor(() => expect(result.current.data?.pages).toHaveLength(1));

        await act(() => result.current.fetchNextPage());

        expect(vi.mocked(getBulkFiles).mock.calls[1][0]).toMatchObject({ data: { cursor: "c_files_2", dataset: "f13" } });

        rerender({ dataset: "nport" });

        await waitFor(() => expect(getBulkFiles).toHaveBeenCalledTimes(3));

        expect(vi.mocked(getBulkFiles).mock.calls[2][0]).toMatchObject({ data: { cursor: undefined, dataset: "nport" } });
    });
});
