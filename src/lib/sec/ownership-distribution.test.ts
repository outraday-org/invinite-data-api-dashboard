import { describe, expect, it } from "vitest";

import type { V2Holder, V2InsiderHolding } from "@/lib/api/types";

import { holderDistribution, insiderDistribution, insiderShareEquivalent, largestOwnershipSlices } from "@/lib/sec/ownership-distribution";
import { V2_HOLDERS_13F, V2_HOLDERS_NPORT, V2_INSIDER_HOLDINGS } from "@/lib/sec/v2-fixtures";

const holder = (patch: Partial<V2Holder> = {}): V2Holder => ({ ...V2_HOLDERS_13F.data[0], ...patch });

const insider = (patch: Partial<V2InsiderHolding> = {}): V2InsiderHolding => ({ ...V2_INSIDER_HOLDINGS.data[0], ...patch });

describe("holder share distributions", () => {
    it("excludes options, principal, missing/nonfinite/nonpositive shares and duplicate page positions", () => {
        expect(holderDistribution([
            holder({ shares: 100 }),
            holder({ shares: 100 }),
            holder({ put_call: "Call", shares: 10_000 }),
            holder({ shares: 20_000, shares_type: "PRN" }),
            holder({ shares: null }),
            holder({ shares: Number.NaN }),
            holder({ shares: -10 }),
            holder({ shares: 0 }),
        ])).toEqual([{ id: "13f:0000102909", name: "VANGUARD GROUP INC", value: 100 }]);
    });

    it("uses share units for N-PORT and keeps series separate even under the same trust", () => {
        const row = V2_HOLDERS_NPORT.data[0];

        expect(holderDistribution([
            { ...row, shares: 30 },
            { ...row, holder: { ...row.holder, fund_key: "S000000002", name: "Other series" }, shares: 20 },
            { ...row, shares: 1000, shares_type: "NC" },
            { ...row, shares: 2000, shares_type: "PA" },
        ]).map(slice => slice.value)).toEqual([30, 20]);
    });

    it("does not merge source identities", () => {
        expect(holderDistribution([holder(), holder({ source: "issuer_file" })])).toHaveLength(2);
    });
});

describe("reported insider stock distributions", () => {
    it("keeps the latest loaded report regardless of loading order, including a newer zero or unknown quantity", () => {
        const old = insider({ as_of: "2026-01-01", id: "old", shares_owned: 10_000 });

        const current = insider({ as_of: "2026-02-01", id: "new", shares_owned: 40 });

        expect(insiderDistribution([old, current, current])).toEqual([{ id: "0001214156", name: "Cook Timothy D", value: 40 }]);

        expect(insiderDistribution([current, old])[0].value).toBe(40);

        expect(insiderDistribution([old, { ...current, shares_owned: 0 }])).toEqual([]);

        expect(insiderDistribution([old, { ...current, shares_owned: null }])).toEqual([]);
    });

    it("normalizes common-stock spelling aliases without collapsing distinct share classes", () => {
        expect(insiderDistribution([
            insider({ as_of: "2026-01-01", id: "old", security_title: "Common Shares", shares_owned: 100 }),
            insider({ as_of: "2026-02-01", id: "new", security_title: " Common  Stock ", shares_owned: 40 }),
            insider({ id: "class-b", security_title: "Class B Common Stock", shares_owned: 10 }),
        ])[0].value).toBe(50);
    });

    it("counts distinct ownership buckets and lines in the latest report, without historical duplicates", () => {
        expect(insiderDistribution([
            insider({ id: "a", shares_owned: 10 }),
            insider({ id: "b", shares_owned: 20 }),
            insider({ direct_indirect: "I", id: "trust", nature_of_ownership: "Trust", shares_owned: 30 }),
        ])[0].value).toBe(60);
    });

    it("excludes unsupported securities, missing identities and dates", () => {
        expect(insiderDistribution([
            insider({ security_title: "Preferred Stock" }),
            insider({ security_title: "Restricted Stock Unit" }),
            insider({ security_title: "Common Stock Units" }),
            insider({ security_title: "Phantom Common Stock" }),
            insider({ security_title: "Right to acquire Common Stock" }),
            insider({ security_title: null }),
            insider({ owner_cik: null }),
            insider({ as_of: null }),
        ])).toEqual([]);
    });
});

const derivative = (patch: Partial<V2InsiderHolding> = {}): V2InsiderHolding => insider({
    conversion_exercise_price: 0,
    id: "rsu",
    is_derivative: true,
    security_title: "Restricted Stock Unit",
    shares_owned: null,
    underlying_security_title: "Common Stock",
    underlying_shares: 60,
    ...patch,
});

describe("insider common-share equivalents", () => {
    it("uses stated underlying shares with no one-to-one fallback, independently of derivative unit count", () => {
        expect(insiderShareEquivalent(derivative())).toBe(60);

        expect(insiderShareEquivalent(derivative({ security_title: "Stock Option", shares_owned: 3, underlying_shares: 300 }))).toBe(300);

        expect(insiderShareEquivalent(derivative({ shares_owned: 300, underlying_shares: null }))).toBeNull();

        expect(insiderShareEquivalent(derivative({ underlying_shares: 0 }))).toBe(0);

        expect(insiderShareEquivalent(derivative({ underlying_shares: Number.NaN }))).toBeNull();

        expect(insiderShareEquivalent(derivative({ underlying_shares: -1 }))).toBeNull();

        expect(insiderShareEquivalent(insider({ shares_owned: 120 }))).toBe(120);
    });

    it("excludes unknown/non-common underlying securities even when units or underlying quantity exist", () => {
        for (const title of [null, "Preferred Stock", "Stock Options", "Common Stock Units", "Phantom Common Stock"]) {
            const row = derivative({ underlying_security_title: title });

            expect(insiderShareEquivalent(row)).toBeNull();

            expect(insiderDistribution([row])).toEqual([]);
        }
    });

    it("combines stock and derivative equivalents per owner without replacing either position", () => {
        expect(insiderDistribution([
            insider({ shares_owned: 100 }),
            derivative(),
            derivative({ id: "option", security_title: "Stock Option", shares_owned: 2, underlying_shares: 200 }),
        ])).toEqual([{ id: "0001214156", name: "Cook Timothy D", value: 360 }]);
    });

    it("preserves instruments with different exercise prices, exercise dates, expiries or underlying classes", () => {
        expect(insiderDistribution([
            derivative(),
            derivative({ conversion_exercise_price: 10, id: "price" }),
            derivative({ exercise_date: "2027-01-01", id: "vest" }),
            derivative({ expiration_date: "2030-01-01", id: "expiry" }),
            derivative({ id: "class", underlying_security_title: "Class B Common Stock" }),
        ])[0].value).toBe(300);
    });

    it("supersedes older derivative snapshots even with unknown/zero equivalents and deduplicates ids", () => {
        const old = derivative({ as_of: "2026-01-01", id: "old", underlying_shares: 1000 });

        const current = derivative({ as_of: "2026-02-01", id: "current", underlying_shares: 100 });

        expect(insiderDistribution([current, old, current])[0].value).toBe(100);

        expect(insiderDistribution([old, { ...current, underlying_shares: null }])).toEqual([]);

        expect(insiderDistribution([old, { ...current, underlying_shares: 0 }])).toEqual([]);
    });
});

it("groups the tail without changing the total or mutating the input", () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({ id: String(index), name: `Holder ${index}`, value: index + 1 }));

    const slices = largestOwnershipSlices(rows);

    expect(slices).toHaveLength(6);

    expect(slices.at(-1)).toEqual({ id: "other-loaded", name: "Other loaded holders", value: 15 });

    expect(slices.reduce((sum, row) => sum + row.value, 0)).toBe(55);

    expect(rows[0].value).toBe(1);
});
