// @vitest-environment jsdom
import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { InsiderPositionSelection } from "./queries";
import type { InsiderPositionObservationsResponse, InsiderPositionsResponse } from "./types";

import { useInsiderPositions } from "./queries";
import { getInsiderPosition, listInsiderPositionObservations, listInsiderPositions } from "./server-functions";

vi.mock("./server-functions", () => ({
    getInsiderPosition: vi.fn(),
    listInsiderPositionObservations: vi.fn(),
    listInsiderPositions: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const positionList = vi.mocked(listInsiderPositions);

const positionDetail = vi.mocked(getInsiderPosition);

const observations = vi.mocked(listInsiderPositionObservations);

const issue = {
    candidate_position_ids: [],
    id: "issue-1",
    issuer: { cik: "0000018230", name: "Caterpillar", symbol: "CAT" },
    message: "Grant identity could not be established.",
    observation_ids: ["obs-1"],
    owner: { cik: "0000123456", name: null, symbol: null },
    position_id: null,
    reason_codes: ["ambiguous_grant"],
    resolution_status: "unresolved",
    security_class: null,
    sources: [],
} satisfies InsiderPositionsResponse["data"][number];

const meta: InsiderPositionsResponse["meta"] = {
    exclusions: [{ position_count: 1, reason: "ambiguous_grant" }],
    readiness: {
        coverage_end: null,
        coverage_start: null,
        last_report_date: null,
        missing_history: false,
        pending_rebuild: false,
        published_at: "2026-11-30T00:00:00Z",
        status: "ready",
    },
    resolved_count: 0,
    snapshot: "first.signature",
    snapshot_expires_at: "2026-12-01T00:00:00Z",
    summaries: [],
    unresolved_count: 1,
};

function page(cursor: null | string = null, snapshot = meta.snapshot): InsiderPositionsResponse {
    return { data: [issue], has_more: cursor !== null, meta: { ...meta, snapshot }, next_cursor: cursor };
}

const observation: InsiderPositionObservationsResponse["data"][number] = {
    accepted_at: null,
    effective_date: null,
    filed_at: null,
    id: "obs-1",
    issuer: issue.issuer,
    kind: "holding_snapshot",
    owner: issue.owner,
    position_id: null,
    quantity: null,
    quantity_basis: "target",
    report_date: null,
    source: {
        accepted_at: null, accession: "0000018230-26-000001", checksum: "checksum", document_url: null, evidence: [],
        filed_at: null, locator: null, report_date: null,
    },
    supersedes_observation_ids: [],
    underlying_quantity: "9007199254740993.125",
    unit: "shares",
    unresolved_group_id: issue.id,
};

const problem = (status: number, code: string) => Object.assign(new Error(code), { body: { error: code, message: code }, code, status });

function testClient() {
    const client = new QueryClient();

    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

    return { client, wrapper };
}

const filter = {
    company: "CAT",
    enabled: true,
    includeUnresolved: true,
    isDerivative: false,
    limit: 1,
    owner: "123456",
    securityClass: "common",
    state: "all",
} as const;

beforeEach(() => {
    vi.clearAllMocks();

    positionList.mockReset().mockResolvedValue(page());

    positionDetail.mockReset().mockResolvedValue({ data: issue, lineage: [], meta });

    observations.mockReset().mockResolvedValue({ data: [observation], has_more: false, meta, next_cursor: null });

    useApiKeyStore.setState({ apiKey: "fixture-key", apiKeyUpdatedAt: 123, hasHydrated: true });
});

describe("Positions pin and readiness", () => {
    it("keeps all three reads lazy and preserves the originating pin through cursor pagination and key rotation", async () => {
        positionList.mockResolvedValueOnce(page("next.signature")).mockResolvedValueOnce(page(null, "rotated.signature"));

        observations.mockResolvedValueOnce({ data: [observation], has_more: true, meta, next_cursor: "obs.signature" });

        const { wrapper } = testClient();

        const hook = renderHook<ReturnType<typeof useInsiderPositions>, { enabled: boolean; selection?: InsiderPositionSelection }>(
            ({ enabled, selection }) => useInsiderPositions({ ...filter, enabled }, selection),
            { initialProps: { enabled: false }, wrapper },
        );

        expect(positionList).not.toHaveBeenCalled();

        hook.rerender({ enabled: true });

        await waitFor(() => expect(hook.result.current.meta).toEqual(meta));

        expect(positionDetail).not.toHaveBeenCalled();

        expect(observations).not.toHaveBeenCalled();

        const walkKey = hook.result.current.walkKey ?? "";

        await act(() => hook.result.current.fetchNextPage());

        expect(hook.result.current.meta).toEqual(meta);

        await waitFor(() => expect(hook.result.current.data?.pages).toHaveLength(2));

        expect(positionList.mock.lastCall?.[0].data).toEqual({
            apiKey: "fixture-key", company: "CAT", cursor: "next.signature", includeUnresolved: true,
            isDerivative: false, limit: 1, owner: "123456", securityClass: "common", snapshot: "first.signature", state: "all",
        });

        hook.rerender({ enabled: true, selection: { id: "issue-1", walkKey } });

        await waitFor(() => expect(hook.result.current.detail.data?.data).toEqual(issue));

        expect(observations).not.toHaveBeenCalled();

        expect(positionDetail.mock.lastCall?.[0].data).toEqual({ apiKey: "fixture-key", id: "issue-1", snapshot: "first.signature" });

        hook.rerender({ enabled: true, selection: { id: "issue-1", observationsEnabled: true, walkKey } });

        await waitFor(() => expect(hook.result.current.observations.data?.pages[0].data[0]).toEqual(observation));

        await act(() => hook.result.current.observations.fetchNextPage());

        expect(observations.mock.lastCall?.[0].data).toMatchObject({ cursor: "obs.signature", id: "issue-1", snapshot: "first.signature" });

        act(() => useApiKeyStore.setState({ apiKey: "new-key", apiKeyUpdatedAt: 124 }));

        await waitFor(() => expect(positionList.mock.lastCall?.[0].data.apiKey).toBe("new-key"));

        expect(hook.result.current.walkKey).not.toBe(walkKey);

        expect(hook.result.current.detail.data).toBeNull();

        expect(hook.result.current.observations.data).toBeNull();

        expect(positionDetail).toHaveBeenCalledTimes(1);

        expect(observations).toHaveBeenCalledTimes(2);
    });

    it("refreshes an empty pending list after 30 seconds and stops when the scope is ready", async () => {
        vi.useFakeTimers();

        try {
            positionList.mockResolvedValueOnce({
                data: [], has_more: false, meta: { ...meta, readiness: { ...meta.readiness, status: "pending" }, unresolved_count: 0 },
                next_cursor: null,
            });

            const hook = renderHook(() => useInsiderPositions(filter), { wrapper: testClient().wrapper });

            await act(() => vi.advanceTimersByTimeAsync(1));

            expect(hook.result.current.coverage).toMatchObject({ status: "pending" });

            expect(positionList).toHaveBeenCalledTimes(1);

            await act(() => vi.advanceTimersByTimeAsync(30_001));

            expect(positionList).toHaveBeenCalledTimes(2);

            expect(hook.result.current.coverage).toBeNull();

            await act(() => vi.advanceTimersByTimeAsync(30_001));

            expect(positionList).toHaveBeenCalledTimes(2);

            expect(positionDetail).not.toHaveBeenCalled();

            expect(observations).not.toHaveBeenCalled();

            expect(toast.error).not.toHaveBeenCalled();
        }
        finally {
            vi.useRealTimers();
        }
    });

    it("clears expanded records on a manual restart even if the API reuses the same pin", async () => {
        const hook = renderHook(({ selection }: { selection?: { id: string; walkKey: string } }) =>
            useInsiderPositions(filter, selection), { initialProps: {}, wrapper: testClient().wrapper });

        await waitFor(() => expect(hook.result.current.meta).toEqual(meta));

        const walkKey = hook.result.current.walkKey ?? "";

        hook.rerender({ selection: { id: issue.id, walkKey } });

        await waitFor(() => expect(hook.result.current.detail.data?.data).toEqual(issue));

        act(() => hook.result.current.restart());

        await waitFor(() => expect(hook.result.current.meta?.snapshot).toBe(meta.snapshot));

        expect(hook.result.current.walkKey).not.toBe(walkKey);

        expect(hook.result.current.detail.data).toBeNull();

        expect(positionDetail).toHaveBeenCalledTimes(1);

        expect(positionList).toHaveBeenCalledTimes(2);
    });

    it("isolates filters and prevents a selected row from crossing list scopes", async () => {
        const hook = renderHook(({ securityClass, walkKey }: { securityClass: string; walkKey: string }) =>
            useInsiderPositions({ ...filter, securityClass }, { id: issue.id, walkKey }), {
            initialProps: { securityClass: "common", walkKey: "" }, wrapper: testClient().wrapper,
        });

        await waitFor(() => expect(hook.result.current.meta).toEqual(meta));

        const walkKey = hook.result.current.walkKey ?? "";

        hook.rerender({ securityClass: "common", walkKey });

        await waitFor(() => expect(hook.result.current.detail.data?.data).toEqual(issue));

        hook.rerender({ securityClass: "another-class", walkKey });

        await waitFor(() => expect(positionList.mock.lastCall?.[0].data.securityClass).toBe("another-class"));

        expect(hook.result.current.detail.data).toBeNull();

        expect(positionDetail).toHaveBeenCalledTimes(1);
    });

    it("does not turn a ready response with omitted unresolved issues into a confirmed empty portfolio", async () => {
        positionList.mockResolvedValueOnce({ data: [], has_more: false, meta, next_cursor: null });

        const hook = renderHook(() => useInsiderPositions({ company: "CAT", enabled: true }), { wrapper: testClient().wrapper });

        await waitFor(() => expect(hook.result.current.meta?.unresolved_count).toBe(1));

        expect(hook.result.current.isGenuineEmpty).toBe(false);
    });

    it.each(["list", "observations"])("retires the whole cached walk on %s continuation expiry until explicit restart", async (which) => {
        positionList.mockResolvedValueOnce(page("next.signature"));

        observations.mockResolvedValueOnce({ data: [observation], has_more: true, meta, next_cursor: "obs.signature" });

        const { client, wrapper } = testClient();

        const hook = renderHook(({ selection }: {
            selection?: { id: string; observationsEnabled: boolean; walkKey: string };
        }) => useInsiderPositions(filter, selection), { initialProps: {}, wrapper });

        await waitFor(() => expect(hook.result.current.meta).toEqual(meta));

        hook.rerender({ selection: { id: issue.id, observationsEnabled: true, walkKey: hook.result.current.walkKey ?? "" } });

        await waitFor(() => expect(hook.result.current.observations.data?.pages).toHaveLength(1));

        expect(hook.result.current.detail.data?.data).toEqual(issue);

        if (which === "list") {
            positionList.mockRejectedValueOnce(problem(409, "restart_required"));

            await act(() => hook.result.current.fetchNextPage());
        }
        else {
            observations.mockRejectedValueOnce(problem(409, "restart_required"));

            await act(() => hook.result.current.observations.fetchNextPage());
        }

        await waitFor(() => expect(hook.result.current.errorState?.kind).toBe("restart_required"));

        expect(hook.result.current.meta).toBeNull();

        expect(hook.result.current.data).toBeNull();

        expect(hook.result.current.walkKey).toBeNull();

        expect(hook.result.current.detail.data).toBeNull();

        expect(hook.result.current.observations.data).toBeNull();

        expect(client.getQueriesData({ queryKey: ["v2", "insider-positions"] }).every(([, data]) => data === undefined)).toBe(true);

        expect(positionList).toHaveBeenCalledTimes(which === "list" ? 2 : 1);

        positionList.mockResolvedValueOnce(page(null, "fresh.signature"));

        act(() => hook.result.current.restart());

        await waitFor(() => expect(hook.result.current.meta?.snapshot).toBe("fresh.signature"));

        expect(positionList.mock.lastCall?.[0].data).not.toHaveProperty("cursor");

        expect(positionList.mock.lastCall?.[0].data).not.toHaveProperty("snapshot");

        expect(positionDetail).toHaveBeenCalledTimes(1);

        expect(toast.error).not.toHaveBeenCalled();
    });

    it.each([
        [401, "unauthorized", "error"],
        [403, "plan_required", "tier"],
        [404, "not_covered", "readiness"],
        [409, "different_conflict", "error"],
        [503, "unavailable", "readiness"],
    ])("preserves a %s %s continuation failure without clearing known data or fabricating an empty balance", async (status, code, kind) => {
        positionList.mockResolvedValueOnce(page("next.signature")).mockRejectedValueOnce(problem(status, code));

        const hook = renderHook(() => useInsiderPositions(filter), { wrapper: testClient().wrapper });

        await waitFor(() => expect(hook.result.current.meta).toEqual(meta));

        await act(() => hook.result.current.fetchNextPage());

        await waitFor(() => expect(hook.result.current.errorState?.kind).toBe(kind));

        expect(hook.result.current.error).toMatchObject({ code, status });

        expect(hook.result.current.meta).toEqual(meta);

        expect(hook.result.current.isGenuineEmpty).toBe(false);

        expect(positionList).toHaveBeenCalledTimes(2);

        expect(toast.error).not.toHaveBeenCalled();
    });

    it.each([
        ["pending", false, "pending"],
        ["partial", false, "partial"],
        ["ready", false, undefined],
        [undefined, false, "unknown"],
        ["ready", true, "partial"],
    ] as const)("requires explicit complete processing for an empty answer (%s, missing history %s)", async (status, missingHistory, notice) => {
        const response = {
            data: [], has_more: false, meta: { ...meta, readiness: status ? { ...meta.readiness, missing_history: missingHistory, status } : undefined, unresolved_count: 0 },
            next_cursor: null,
        };

        // Simulates an older incomplete response where a required readiness object is missing.
        positionList.mockResolvedValueOnce(response as InsiderPositionsResponse);

        const hook = renderHook(() => useInsiderPositions(filter), { wrapper: testClient().wrapper });

        await waitFor(() => expect(hook.result.current.meta).not.toBeNull());

        expect(hook.result.current.coverage).toEqual(notice ? expect.objectContaining({ kind: "readiness", status: notice }) : null);

        expect(hook.result.current.isGenuineEmpty).toBe(!notice);
    });
});
