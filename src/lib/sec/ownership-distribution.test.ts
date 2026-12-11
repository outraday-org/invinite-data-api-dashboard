import { describe, expect, it } from "vitest";

import type { V2Holder, V2HolderPosition, V2InsiderHolding } from "@/lib/api/types";

import { holderDistribution, insiderShareEquivalent, largestOwnershipSlices } from "@/lib/sec/ownership-distribution";
import { V2_HOLDERS_13DG, V2_HOLDERS_13F, V2_HOLDERS_NPORT, V2_INSIDER_HOLDINGS } from "@/lib/sec/v2-fixtures";

/** A fixture row of a position source (13F, N-PORT, issuer file). */
function position(row: undefined | V2Holder): V2HolderPosition {
    if (!row || row.source === "13dg") throw new Error("not a position row");

    return row;
}

const holder = (patch: Partial<V2HolderPosition> = {}): V2HolderPosition => ({ ...position(V2_HOLDERS_13F.data[0]), ...patch });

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
        ])).toEqual([{ id: "13f:0000102909", link: { cik: "0000102909", symbol: null }, name: "VANGUARD GROUP INC", value: 100 }]);
    });

    it("uses share units for N-PORT and keeps series separate even under the same trust", () => {
        const row = position(V2_HOLDERS_NPORT.data[0]);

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

    it("leaves out 13D / 13G rows: a percent of class is not a position", () => {
        expect(holderDistribution([...V2_HOLDERS_13DG.data, holder()])).toHaveLength(1);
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
        }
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
