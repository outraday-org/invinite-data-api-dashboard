import { beforeEach, describe, expect, it, vi } from "vitest";

import type { V2Instrument } from "@/lib/api/types";

import { ApiRequestError } from "@/lib/api/errors";

import type { AlertSubject, AlertSubjectIdentifier } from "./subject-selection";

import { createAlertSubjectLookup, verifiedOrganization } from "./subject-lookup";

const calls = vi.hoisted(() => ({ filers: vi.fn(), instruments: vi.fn(), resolve: vi.fn() }));

vi.mock("@/lib/api/server-functions", () => ({ getInstruments: calls.instruments, getV2Filers: calls.filers }));

vi.mock("@/lib/api/server-functions-alert-subjects", () => ({ resolveAlertSubjects: calls.resolve }));

const stock: V2Instrument = {
    company: { cik: "0000320193" }, country_code: "US", currency: "USD", cusip: "037833100", datasets: ["profile", "financials"], exchange: "XNAS", fund: null,
    is_active: true, list_date: null, logo_url: "https://example.test/apple.png", matched_former: null, name: "Apple",
    structure: null, symbol: "AAPL", type: "stock",
};

const subject: AlertSubject = {
    cik: "0000320193", coverage: "covered", exchange: "XNAS", isActive: true, key: "instrument:AAPL",
    kind: "stock", logoUrl: stock.logo_url, name: "Apple", ownRegistrant: true, symbol: "AAPL",
};

beforeEach(() => {
    vi.resetAllMocks();

    calls.instruments.mockResolvedValue({ data: [stock] });

    calls.filers.mockResolvedValue({ data: [] });

    calls.resolve.mockImplementation(({ data }: { data: { inputs: Array<AlertSubjectIdentifier> } }) => Promise.resolve({
        data: data.inputs.map(input => ({ input, status: "found", subjects: [subject] })),
    }));
});

describe("public authoritative alert subject lookup", () => {
    it("batches concurrent selections and deduplicates exact identities using the user key", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        const input = { kind: "symbol", value: "aapl" } as const;

        const answers = await Promise.all([
            lookup.resolve(input, { type: "filing" }),
            lookup.resolve({ kind: "symbol", value: "MSFT" }, { type: "filing" }),
            lookup.resolve(input, { type: "filing" }),
        ]);

        expect(calls.resolve).toHaveBeenCalledTimes(1);

        expect(calls.resolve).toHaveBeenCalledWith({ data: {
            apiKey: "fixture_key", context: { type: "filing" },
            inputs: [{ kind: "symbol", value: "AAPL" }, { kind: "symbol", value: "MSFT" }],
        } });

        expect(answers[0].input).toEqual(input);

        await lookup.resolve(input, { type: "filing" });

        expect(calls.resolve).toHaveBeenCalledTimes(1);
    });

    it("revalidates for alert type, event, volume mode and market changes instead of reusing stale eligibility", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        const input = { kind: "symbol", value: "BTC" } as const;

        await lookup.resolve(input, { type: "price" });

        await lookup.resolve(input, { type: "price" }, subject, "crypto");

        await lookup.resolve(input, { type: "volume_spike", volumeMode: "session" }, subject, "us_stock");

        await lookup.resolve(input, { event: "earnings_call", type: "event_countdown" });

        expect(calls.resolve).toHaveBeenCalledTimes(4);

        expect(calls.resolve.mock.calls[1][0].data.context.assetClass).toBe("crypto");

        expect(calls.resolve.mock.calls[2][0].data.context.assetClass).toBe("stock");
    });

    it("preserves CIK identity and does not treat a found person as a selectable organization", async () => {
        calls.resolve.mockResolvedValueOnce({ data: [{ input: { kind: "cik", value: "0000000001" }, status: "unverified", subjects: [] }] });

        const answer = await createAlertSubjectLookup("fixture_key").resolve({ kind: "cik", value: "1" }, { type: "filing" });

        expect(answer).toEqual({ input: { kind: "cik", value: "1" }, status: "unverified", subjects: [] });

        expect(verifiedOrganization({ entity_type: "individual", listing: { ticker: "AAPL" }, sic: "6282" })).toBe(false);
    });

    it("resolves crypto and commodities through the API instead of inventing an unknown US instrument", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        for (const market of ["crypto", "commodity"] as const) {
            const input = { kind: "symbol", value: market === "crypto" ? "bitcoin" : "XAUUSD" } as const;

            calls.resolve.mockResolvedValueOnce({ data: [{ input, status: "found", subjects: [{ ...subject, kind: market }] }] });

            expect(await lookup.resolve(input, { type: "price" }, undefined, market)).toMatchObject({ status: "found", subjects: [{ kind: market }] });
        }

        expect(calls.instruments).not.toHaveBeenCalled();
    });

    it("preserves unknown and ambiguous answers; failures are not cached and never automatically retried", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        for (const status of ["unknown", "ambiguous"] as const) {
            const input = { kind: "symbol", value: status } as const;

            calls.resolve.mockResolvedValueOnce({ data: [{ input, status, subjects: [] }] });

            expect(await lookup.resolve(input, { type: "news" })).toMatchObject({ status });
        }

        const broken = { kind: "symbol", value: "ERROR" } as const;

        calls.resolve.mockRejectedValueOnce(new ApiRequestError(503, { error: "unavailable", message: "Verification unavailable" }));

        await expect(lookup.resolve(broken, { type: "news" })).rejects.toMatchObject({ status: 503 });

        expect(calls.resolve).toHaveBeenCalledTimes(3);

        await lookup.resolve(broken, { type: "news" });

        expect(calls.resolve).toHaveBeenCalledTimes(4);
    });

    it("invalidates resolved metadata after an authoritative write refusal", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        const input = { kind: "symbol", value: "AAPL" } as const;

        await lookup.resolve(input, { type: "news" });

        lookup.invalidate?.([input]);

        await lookup.resolve(input, { type: "news" });

        expect(calls.resolve).toHaveBeenCalledTimes(2);
    });

    it("rejects incomplete or misordered batch answers instead of assigning another instrument to a badge", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        calls.resolve.mockResolvedValueOnce({ data: [{ input: { kind: "symbol", value: "MSFT" }, status: "found", subjects: [subject] }] });

        await expect(lookup.resolve({ kind: "symbol", value: "AAPL" }, { type: "filing" })).rejects.toThrow("incomplete subject resolutions");
    });

    it("keeps batch requests within the contract maximum", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        await Promise.all(Array.from({ length: 101 }, (_, index) => lookup.resolve({ kind: "symbol", value: `SYM${index}` }, { type: "filing" })));

        expect(calls.resolve.mock.calls.map(([request]) => request.data.inputs.length)).toEqual([100, 1]);
    });

    it("keeps the API's order of instruments and excludes people from institution searches without any People endpoint", async () => {
        calls.instruments.mockResolvedValue({ data: [{ ...stock, symbol: "SPY", type: "etf" }, { ...stock, symbol: "DNUT" }] });

        calls.filers.mockResolvedValue({ data: [
            { cik: "1", entity_type: "other", name: "Institution", sic: "6282" },
            { cik: "2", entity_type: "individual", name: "Person", sic: "6282" },
        ] });

        const results = await createAlertSubjectLookup("fixture_key").search("spy", ["stock", "etf", "filer"]);

        expect(results.map(result => result.symbol ?? result.cik)).toEqual(["SPY", "DNUT", "1"]);

        expect(calls.resolve).not.toHaveBeenCalled();
    });

    it("searches exact CIKs and crypto tabs through the resolver", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        expect(await lookup.search("320193", ["stock"])).toMatchObject([{ symbol: "AAPL" }]);

        calls.resolve.mockResolvedValueOnce({ data: [{ input: { kind: "symbol", value: "BITCOIN" }, status: "found", subjects: [{ ...subject, kind: "crypto" }] }] });

        expect(await lookup.search("bitcoin", ["crypto"])).toMatchObject([{ kind: "crypto" }]);

        expect(calls.instruments).not.toHaveBeenCalled();

        expect(calls.filers).not.toHaveBeenCalled();
    });

    it("searches CIK organizations on the institutions tab and avoids duplicate search/canonical rows on All", async () => {
        const lookup = createAlertSubjectLookup("fixture_key");

        expect(await lookup.search("320193", ["filer"])).toMatchObject([{ cik: "0000320193", kind: "filer", symbol: null }]);

        const all = await lookup.search("aapl", ["stock", "crypto", "commodity"]);

        expect(all.filter(result => result.symbol === "AAPL")).toHaveLength(1);

        expect(calls.resolve).toHaveBeenCalledTimes(3);
    });
});
