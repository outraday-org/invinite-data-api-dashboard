import { describe, expect, it } from "vitest";

import { AAPL_INSTRUMENT, ACA_INSTRUMENT, GLD_INSTRUMENT, MBSX_INSTRUMENT, PDI_INSTRUMENT, REUSED_DELISTED_INSTRUMENT, SPY_INSTRUMENT, TQQQ_INSTRUMENT, VXX_INSTRUMENT } from "@/lib/instruments-fixtures";

import { datasetGateText, delistedText, instrumentBadges, instrumentSubject, isInstrumentId, isSymbolParam, MAX_INSTRUMENT_IDS, parseInstrumentIdList, sectionOf, servedDatasets, servesSection, SYMBOL_MAX_LENGTH } from "./instruments";

describe("instrument badges", () => {
    it("one type badge; an exchange-traded trust adds Trust; a delisted symbol says so", () => {
        expect(instrumentBadges(AAPL_INSTRUMENT)).toEqual(["Stock"]);

        expect(instrumentBadges(TQQQ_INSTRUMENT)).toEqual(["ETF"]);

        expect(instrumentBadges(PDI_INSTRUMENT)).toEqual(["Closed-end fund"]);

        expect(instrumentBadges(GLD_INSTRUMENT)).toEqual(["ETF", "Trust"]);

        expect(instrumentBadges(VXX_INSTRUMENT)).toEqual(["ETN"]);

        expect(instrumentBadges({ ...AAPL_INSTRUMENT, is_active: false })).toEqual(["Stock", "Delisted"]);
    });
});

describe("sections from datasets", () => {
    it("reads the section of a path", () => {
        expect(sectionOf("/AAPL")).toBe("");

        expect(sectionOf("/AAPL/holders")).toBe("holders");

        expect(sectionOf("/AAPL/earnings-calls/0b6f")).toBe("earnings-calls");

        expect(sectionOf("/")).toBeUndefined();
    });

    it("a stock has no fund holdings; a registered fund has no financials; a trust has no holdings; an ETN has holders, no filings", () => {
        expect(servesSection(AAPL_INSTRUMENT.datasets, "holdings")).toBe(false);

        expect(servesSection(AAPL_INSTRUMENT.datasets, "financials")).toBe(true);

        expect(servesSection(SPY_INSTRUMENT.datasets, "financials")).toBe(false);

        expect(servesSection(SPY_INSTRUMENT.datasets, "insider-trades")).toBe(false);

        expect(servesSection(SPY_INSTRUMENT.datasets, "holdings")).toBe(true);

        expect(servesSection(GLD_INSTRUMENT.datasets, "holdings")).toBe(false);

        expect(servesSection(PDI_INSTRUMENT.datasets, "earnings-calls")).toBe(true);

        expect(servesSection(VXX_INSTRUMENT.datasets, "holders")).toBe(true);

        expect(servesSection(VXX_INSTRUMENT.datasets, "filings")).toBe(false);

        // The market pages are top-level routes now: no `$ticker` section.
        expect(servesSection(VXX_INSTRUMENT.datasets, "ipos")).toBe(false);

        expect(servesSection(AAPL_INSTRUMENT.datasets, "no-such-page")).toBe(false);
    });

    it("the gate sentence names the type, and an exchange-traded trust's structure", () => {
        expect(datasetGateText(SPY_INSTRUMENT, "financials")).toBe("SPY is an ETF: financial statements are not served for it.");

        expect(datasetGateText(VXX_INSTRUMENT, "filings")).toBe("VXX is an ETN: filings are not served for it.");

        expect(datasetGateText(GLD_INSTRUMENT, "fund_holdings")).toMatch(/^GLD is an ETF structured as an exchange-traded trust: it files no holdings report/);
    });
});

describe("isSymbolParam", () => {
    it("a symbol-sized segment can be asked; an empty or longer one never is (UI walk F008)", () => {
        expect(SYMBOL_MAX_LENGTH).toBe(15);

        expect(isSymbolParam("BRK.B")).toBe(true);

        expect(isSymbolParam("ABCDEFGHIJKLMNO")).toBe(true);

        expect(isSymbolParam("ABCDEFGHIJKLMNOP")).toBe(false);

        expect(isSymbolParam("019a1234567870008000123456789abc")).toBe(false);

        expect(isSymbolParam("  ")).toBe(false);
    });
});

describe("isInstrumentId and parseInstrumentIdList", () => {
    const LEADING_ZERO = "01900000000070008000000000000001";

    const VALID = "019a1234567870008000123456789abc";

    it("accepts only raw 32-char lowercase hex UUIDv7 strings without trimming or case-folding", () => {
        expect(isInstrumentId(LEADING_ZERO)).toBe(true);

        expect(isInstrumentId(VALID)).toBe(true);

        expect(isInstrumentId(VALID.toUpperCase())).toBe(false);

        expect(isInstrumentId(` ${VALID}`)).toBe(false);

        expect(isInstrumentId(`${VALID} `)).toBe(false);

        expect(isInstrumentId(`${VALID}\n`)).toBe(false);

        expect(isInstrumentId("019a1234-5678-7000-8000-123456789abc")).toBe(false);

        // Wrong version nibble (4 instead of 7) and wrong variant nibble (7 instead of 8/9/a/b).
        expect(isInstrumentId("019a1234567840008000123456789abc")).toBe(false);

        expect(isInstrumentId("019a1234567870007000123456789abc")).toBe(false);

        expect(isInstrumentId("AAPL")).toBe(false);
    });

    it("enforces 1..50 raw IDs without trimming or empty items", () => {
        expect(MAX_INSTRUMENT_IDS).toBe(50);

        expect(parseInstrumentIdList(LEADING_ZERO)).toBe(LEADING_ZERO);

        expect(parseInstrumentIdList([LEADING_ZERO, VALID])).toBe(`${LEADING_ZERO},${VALID}`);

        expect(parseInstrumentIdList(`${LEADING_ZERO},${VALID}`)).toBe(`${LEADING_ZERO},${VALID}`);

        expect(parseInstrumentIdList([])).toBeNull();

        expect(parseInstrumentIdList("")).toBeNull();

        expect(parseInstrumentIdList(`${LEADING_ZERO}, ${VALID}`)).toBeNull();

        expect(parseInstrumentIdList(`${LEADING_ZERO},`)).toBeNull();

        const fifty = Array.from({ length: 50 }, (_, index) => `0190000000007000800000000000${String(index).padStart(4, "0")}`);

        expect(parseInstrumentIdList(fifty)).toBe(fifty.join(","));

        expect(parseInstrumentIdList([...fifty, VALID])).toBeNull();
    });
});

describe("released delisted history", () => {
    it("keeps every instrument's exact API datasets, including reused symbols", () => {
        for (const instrument of [AAPL_INSTRUMENT, ACA_INSTRUMENT, REUSED_DELISTED_INSTRUMENT, MBSX_INSTRUMENT]) {
            expect(servedDatasets(instrument)).toBe(instrument.datasets);
        }

        expect(servesSection(servedDatasets(ACA_INSTRUMENT), "filings")).toBe(true);

        expect(servesSection(servedDatasets(ACA_INSTRUMENT), "financials")).toBe(false);

        expect(servesSection(servedDatasets(ACA_INSTRUMENT), "insider-trades")).toBe(false);

        expect(servesSection(servedDatasets(MBSX_INSTRUMENT), "dividends")).toBe(true);

        expect(servesSection(servedDatasets(MBSX_INSTRUMENT), "holdings")).toBe(false);

        expect(servesSection(servedDatasets(REUSED_DELISTED_INSTRUMENT), "dividends")).toBe(false);
    });

    it("names only eligible history using labels and fallback words, plus its filer", () => {
        expect(delistedText(ACA_INSTRUMENT)).toContain("ACA is delisted. Its eligible history (filings, earnings calls and events, transcripts, guidance, beneficial ownership, insider sale notices, people, company documents, ipos) is still served; the company profile is not. Its SEC filer record stays available.");

        expect(delistedText(ACA_INSTRUMENT)).not.toMatch(/financial|insider trades|insider holdings/);

        expect(delistedText(MBSX_INSTRUMENT)).toBe("MBSX is delisted. Its eligible history (dividends) is still served. Its instrument record stays available.");

        expect(delistedText({ ...MBSX_INSTRUMENT, datasets: ["profile"] })).toBe("MBSX is delisted. No eligible historical data is served. Its instrument record stays available.");
    });

    it("prefers a delisted CIK, preserving listed tickers and keyless historical subjects", () => {
        expect(instrumentSubject(ACA_INSTRUMENT)).toBe("0001739445");

        expect(instrumentSubject(REUSED_DELISTED_INSTRUMENT)).toBe("0001739445");

        expect(instrumentSubject(AAPL_INSTRUMENT)).toBe("AAPL");

        expect(instrumentSubject(MBSX_INSTRUMENT)).toBe("MBSX");

        expect(instrumentSubject({ ...ACA_INSTRUMENT, company: { cik: null } })).toBe("ACA");
    });
});
