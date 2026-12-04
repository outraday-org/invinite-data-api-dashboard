import { describe, expect, it } from "vitest";

import { V2_HOLDERS_13F, V2_INSIDER_TRADES } from "@/lib/sec/v2-fixtures";

import type { AlertSubjectEntry } from "./subject-selection-state";

import {
    bareCik,
    formattedCik,
    managersOfHolders,
    mergePeople,
    ownersOfTrades,
    personIssuersOf,
    storedCiksOf,
} from "./alert-person-options";

const subject = (key: string, cik: null | string, symbol: null | string): AlertSubjectEntry => ({
    input: { kind: "symbol", value: symbol ?? cik ?? key },
    status: "found",
    subject: {
        cik,
        coverage: "covered",
        exchange: null,
        isActive: true,
        key,
        kind: "stock",
        logoUrl: null,
        name: key,
        ownRegistrant: true,
        symbol,
    },
});

describe("the person picker's fold", () => {
    it("reads each owner once by its bare CIK, with its role, and skips a row naming no owner CIK", () => {
        const owners = ownersOfTrades([...V2_INSIDER_TRADES.data, ...V2_INSIDER_TRADES.data]);

        expect(owners).toEqual([{ cik: "1631982", detail: "SVP, General Counsel", name: "Adams Katherine L" }]);
    });

    it("keeps 13F managers only: a 13D/G filer (Data API 16 `13dg` rows) or a fund is left out", () => {
        const [row] = V2_HOLDERS_13F.data;

        const managers = managersOfHolders([
            row,
            { holder: { cik: "0000999999", name: "Activist LP" }, source: "13dg", value_usd: null },
            { holder: { cik: "0000888888", name: "Some Fund" }, source: "nport", value_usd: 5 },
        ]);

        expect(managers.map(manager => manager.cik)).toEqual([bareCik(row.holder.cik ?? "")]);

        expect(managers[0].detail).toMatch(/position$/u);
    });

    it("merges issuers by CIK, sorted by name", () => {
        expect(mergePeople([
            [{ cik: "2", detail: null, name: "Zed" }],
            [{ cik: "1", detail: null, name: "Ann" }, { cik: "2", detail: "later", name: "Zed again" }],
        ])).toEqual([{ cik: "1", detail: null, name: "Ann" }, { cik: "2", detail: null, name: "Zed" }]);
    });

    it("asks about every resolved subject: insiders by CIK, managers by ticker", () => {
        const entries = [
            subject("aapl", "0000320193", "AAPL"),
            { input: { kind: "symbol", value: "PEND" }, status: "pending" } satisfies AlertSubjectEntry,
        ];

        expect(personIssuersOf(entries, "owners")).toEqual(["0000320193"]);

        expect(personIssuersOf(entries, "managers")).toEqual(["AAPL"]);

        expect(personIssuersOf([], "owners")).toEqual([]);
    });

    it("reads the stored CIKs of the field's text and formats an unexplained one", () => {
        expect(storedCiksOf("1214156, 0001631982\n1214156")).toEqual(["1214156", "0001631982"]);

        expect(formattedCik("0001214156")).toBe("CIK 1214156");
    });
});
