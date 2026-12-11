import { describe, expect, it } from "vitest";

import {
    beneficialDetailsSearch,
    beneficialOwnershipRequest,
    chainStatus,
    executedTradeText,
    insiderSaleNoticesRequest,
    marketWideWindowProblem,
    noticeChainMarkers,
    OWNERSHIP_FORMS_PAGE,
    percentOfClassText,
    supersedesNoteText,
} from "./ownership-forms";
import { V2_INSIDER_SALE_NOTICES } from "./v2-fixtures";

const TODAY = "2026-12-11";

describe("beneficialOwnershipRequest (`/v1/beneficial-ownership`)", () => {
    it("without a company or a valid filer CIK reads every company's filings of the filed window (Data API 19.0)", () => {
        expect(beneficialOwnershipRequest({}, TODAY)).toEqual({
            company: undefined,
            current: undefined,
            filer: undefined,
            from: undefined,
            limit: OWNERSHIP_FORMS_PAGE,
            marketWide: true,
            to: undefined,
            type: undefined,
        });

        expect(beneficialOwnershipRequest({ filer: "abc" }, TODAY)?.marketWide).toBe(true);

        expect(beneficialOwnershipRequest({ from: "2026-12-05", type: "activist" }, TODAY)).toMatchObject({ from: "2026-12-05", marketWide: true, type: "activist" });

        expect(beneficialOwnershipRequest({ from: "2026-12-01", to: "2026-12-07" }, TODAY)).toMatchObject({ from: "2026-12-01", marketWide: true, to: "2026-12-07" });
    });

    it("sends nothing for a market-wide window of more than 7 filed days (the API refuses it)", () => {
        expect(beneficialOwnershipRequest({ from: "2026-12-01" }, TODAY)).toBeNull();

        expect(beneficialOwnershipRequest({ from: "2026-11-01", to: "2026-11-08" }, TODAY)).toBeNull();

        expect(marketWideWindowProblem({ from: "2026-12-01" }, false, TODAY)).toMatch(/at most 7 filed days/);

        expect(marketWideWindowProblem({ from: "2026-12-01" }, true, TODAY)).toBeNull();
    });

    it("company list and / or filer CIKs, the type, current=false only for the full chain, days in order", () => {
        expect(beneficialOwnershipRequest({ company: "AAPL,MSFT" }, TODAY)).toEqual({
            company: "AAPL,MSFT",
            current: undefined,
            filer: undefined,
            from: undefined,
            limit: OWNERSHIP_FORMS_PAGE,
            marketWide: false,
            to: undefined,
            type: undefined,
        });

        expect(beneficialOwnershipRequest({ chain: "full", filer: "0000102909, 102909, x, 1067983", from: "2025-12-31", to: "2025-01-01", type: "passive" }, TODAY)).toEqual({
            company: undefined,
            current: false,
            filer: "102909,1067983",
            from: "2025-01-01",
            limit: OWNERSHIP_FORMS_PAGE,
            marketWide: false,
            to: "2025-12-31",
            type: "passive",
        });
    });
});

describe("insiderSaleNoticesRequest (`/v1/insider-sale-notices`)", () => {
    it("a company or a seller CIK scopes the list; neither = every issuer's notices of the window; sends the owner list as digits", () => {
        expect(insiderSaleNoticesRequest({ filer: "102909" }, TODAY)).toEqual({ company: undefined, from: undefined, limit: OWNERSHIP_FORMS_PAGE, marketWide: true, owner: undefined, to: undefined });

        expect(insiderSaleNoticesRequest({ from: "2025-01-01" }, TODAY)).toBeNull();

        expect(insiderSaleNoticesRequest({ from: "2025-01-01", owner: "1214156" }, TODAY)).toEqual({ company: undefined, from: "2025-01-01", limit: OWNERSHIP_FORMS_PAGE, marketWide: false, owner: "1214156", to: undefined });

        expect(insiderSaleNoticesRequest({ company: "AAPL", type: "activist" }, TODAY)?.company).toBe("AAPL");
    });
});

describe("chain and percent helpers", () => {
    it("percent of class as filed (7.5 = 7.5 %)", () => {
        expect(percentOfClassText(7.5)).toBe("7.5%");

        expect(percentOfClassText(9.923)).toBe("9.92%");

        expect(percentOfClassText(null)).toBe("—");
    });

    it("a 13D / 13G filing: latest or superseded, what it follows and how that is known, what superseded it", () => {
        expect(chainStatus({ is_current: true, superseded_by: null, supersedes_accession: "0000102909-24-000877", supersedes_note: "chain" })).toMatchObject({
            ambiguous: null,
            label: "Latest",
            supersededBy: null,
            supersedes: "0000102909-24-000877",
        });

        expect(chainStatus({ is_current: false, superseded_by: "B", supersedes_accession: null, supersedes_note: "ambiguous:3" })).toMatchObject({
            ambiguous: 3,
            label: "Superseded",
            noteText: "3 possible predecessors, none chosen",
            supersededBy: "B",
            supersedes: null,
        });

        expect(supersedesNoteText("stated")).toMatch(/amendment states/);

        expect(supersedesNoteText("registry")).toMatch(/SEC filing/);

        expect(supersedesNoteText("something_new")).toBe("something_new");
    });

    it("a Form 144 notice: replaces / replaced by markers with how the replaced notice is known", () => {
        expect(noticeChainMarkers({ replaced_by: null, replaces_accession: null, replaces_note: null })).toEqual([]);

        const markers = noticeChainMarkers({ replaced_by: "B", replaces_accession: "A", replaces_note: "stated" });

        expect(markers.map(marker => marker.text)).toEqual(["Replaces A", "Replaced by B"]);

        expect(markers[0].title).toMatch(/amendment states/);

        expect(noticeChainMarkers({ replaced_by: null, replaces_accession: null, replaces_note: "ambiguous:2" }).map(marker => marker.text)).toEqual(["Replaces: 2 candidates"]);
    });

    it("an executed Form 4 sale in words", () => {
        expect(executedTradeText(V2_INSIDER_SALE_NOTICES.data[0].executed_trades[0])).toBe("Oct 6, 2025 · 100,000 sh @ $257.80 ($25,780,000)");
    });

    it("a 13D / 13G holder's details path → the ownership filings page's state", () => {
        expect(beneficialDetailsSearch("/v1/beneficial-ownership?company=0000320193&filer=0000102909")).toEqual({ company: "0000320193", filer: "0000102909" });

        expect(beneficialDetailsSearch("/v1/beneficial-ownership?company=0000320193")).toEqual({ company: "0000320193", filer: undefined });

        expect(beneficialDetailsSearch("/v1/holders?symbol=AAPL")).toBeNull();
    });
});
