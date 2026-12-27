import { describe, expect, it } from "vitest";

import { AAPL_INSTRUMENT, GLD_INSTRUMENT, PDI_INSTRUMENT, SPY_INSTRUMENT, VXX_INSTRUMENT } from "@/lib/instruments-fixtures";

import {
    ACCOUNT_NAV,
    BROWSE_NAV,
    filerContextAnchors,
    filerSubjectLabel,
    HELP_NAV,
    INSTRUMENT_SECTION_GROUPS,
    instrumentSubjectLabel,
    isManagerFiler,
    MARKET_NAV,
    NAV_GROUPS,
    NAV_PAGES,
    navGroupOfPath,
    searchPages,
    visibleInstrumentItems,
} from "./navigation";

const labels = (datasets: Parameters<typeof visibleInstrumentItems>[0]) => visibleInstrumentItems(datasets).map(item => item.label);

describe("navigation table", () => {
    it("every page but Account sits in exactly one sidebar group (the same objects, never redefined)", () => {
        const grouped = NAV_GROUPS.flatMap(group => group.pages);

        for (const page of NAV_PAGES.filter(entry => entry !== ACCOUNT_NAV)) {
            expect(grouped.filter(entry => entry === page), page.to).toHaveLength(1);
        }

        expect(grouped).toHaveLength(NAV_PAGES.length - 1);

        expect(MARKET_NAV.map(page => page.label).slice(0, 5)).toEqual(NAV_GROUPS[0].pages.map(page => page.label));
    });

    it("the group \"Insiders & Politicians\" sits between Securities and Filings, open by default, with the feed and both directories", () => {
        const ids = NAV_GROUPS.map(group => group.id);

        const group = NAV_GROUPS.find(entry => entry.label === "Insiders & Politicians")!;

        expect(ids.indexOf(group.id)).toBe(ids.indexOf("securities") + 1);

        expect(ids[ids.indexOf(group.id) + 1]).toBe("filings");

        expect(group.defaultOpen).toBe(true);

        expect(group.pages.map(page => page.to)).toEqual(["/insider-politician-trades", "/insiders", "/politicians"]);

        expect(navGroupOfPath("/politicians/P000197")?.id).toBe(group.id);

        expect(navGroupOfPath("/insiders/1007844")?.id).toBe(group.id);

        expect(searchPages("congress").map(page => page.label)).toContain("Politicians");
    });

    it("the ticker tab Politician trades follows Insider trades and needs the politician_trades dataset", () => {
        const ownership = INSTRUMENT_SECTION_GROUPS.find(group => group.label === "Ownership")!;

        expect(ownership.items.map(item => item.label)).toEqual(["Holders", "Holdings", "Insider trades", "Politician trades"]);

        expect(visibleInstrumentItems(["profile", "insider_trades"]).map(item => item.label)).not.toContain("Politician trades");

        expect(visibleInstrumentItems(["profile", "politician_trades"]).map(item => item.label)).toContain("Politician trades");
    });

    it("the group of a path: the page or one below it; `/` only exactly; a ticker page none", () => {
        expect(navGroupOfPath("/")?.id).toBe("market");

        expect(navGroupOfPath("/alerts/new")?.id).toBe("build");

        expect(navGroupOfPath("/people/abc/")?.id).toBe("securities");

        expect(navGroupOfPath("/sec/datasets")?.id).toBe("filings");

        expect(navGroupOfPath("/us-macro/gdp")?.id).toBe("macro");

        expect(navGroupOfPath("/AAPL/dividends")).toBeNull();

        expect(navGroupOfPath("/sec/320193")).toBeNull();
    });

    it("a stock: calls, documents, filings, XBRL, ONE Financials entry, holders, insider trades, no fund holdings", () => {
        expect(labels(AAPL_INSTRUMENT.datasets)).toEqual(["Overview", "Calls", "Investor documents", "Filings", "XBRL", "Financials", "Holders", "Insider trades", "Dividends", "Splits", "News"]);
    });

    it("a registered fund: Holdings and Holders, no Financials; a trust no Holdings; an ETN neither Financials nor Holdings", () => {
        expect(labels(SPY_INSTRUMENT.datasets)).toEqual(["Overview", "Filings", "Holders", "Holdings", "Dividends", "Splits"]);

        expect(labels(GLD_INSTRUMENT.datasets)).not.toContain("Holdings");

        expect(labels(PDI_INSTRUMENT.datasets)).toContain("Calls");

        expect(labels(VXX_INSTRUMENT.datasets)).toEqual(["Overview", "Holders", "Dividends", "Splits"]);
    });

    it("short tab labels only where the sidebar's label is long", () => {
        const tabs = visibleInstrumentItems(AAPL_INSTRUMENT.datasets).map(item => item.shortLabel ?? item.label);

        expect(tabs).toEqual(["Overview", "Calls", "Documents", "Filings", "XBRL", "Financials", "Holders", "Insider trades", "Dividends", "Splits", "News"]);

        expect(INSTRUMENT_SECTION_GROUPS.flatMap(group => group.items).filter(item => item.shortLabel).map(item => item.label)).toEqual(["Investor documents"]);
    });

    it("every section while the datasets are unknown", () => {
        expect(labels(null)).toHaveLength(INSTRUMENT_SECTION_GROUPS.flatMap(group => group.items).length);
    });

    it("distinct icons per item", () => {
        const icons = [...MARKET_NAV, ...BROWSE_NAV, ...HELP_NAV, ...INSTRUMENT_SECTION_GROUPS.flatMap(group => group.items)].map(item => item.icon);

        expect(new Set(icons).size).toBe(icons.length);
    });

    it("subject labels", () => {
        expect(instrumentSubjectLabel(AAPL_INSTRUMENT)).toBe("AAPL · Stock");

        expect(instrumentSubjectLabel(GLD_INSTRUMENT)).toBe("GLD · ETF (trust)");

        expect(instrumentSubjectLabel(PDI_INSTRUMENT)).toBe("PDI · Closed-end fund");

        expect(filerSubjectLabel("Vanguard Group Inc", "102909", true)).toBe("Vanguard Group Inc · Institution");

        expect(filerSubjectLabel(null, "2156369", false)).toBe("CIK 2156369 · SEC filer");
    });

    it("the search's Pages group matches labels, paths and keywords", () => {
        for (const [term, path] of [["CPI", "inflation"], ["payrolls", "labor"], ["treasury", "yield-curve"], ["GDP", "gdp"]]) {
            expect(searchPages(term).some(page => "to" in page && page.to === "/us-macro/" + path)).toBe(true);
        }

        expect(searchPages("ipo").map(page => page.label)).toEqual(["IPOs"]);

        expect(searchPages("calendar").map(page => page.label)).toEqual(expect.arrayContaining(["Earnings calendar", "IPOs"]));

        expect(searchPages("account").map(page => page.label)).toEqual(["Account"]);

        expect(searchPages("  ")).toEqual([]);
    });

    it("a filer's blocks: profile and filings always; fund, offerings and the 13F portfolio when it has them", () => {
        expect(filerContextAnchors(null, false).map(anchor => anchor.label)).toEqual(["Profile", "Filings"]);

        expect(isManagerFiler({ phase: "public" }, ["10-K", "13F-HR"])).toBe(true);

        expect(isManagerFiler({ phase: "public" }, ["10-K"])).toBe(false);

        // UI walk F002 / F003 (Data API `files_13f`): a listed 13F filer keeps `phase: public`; an unlisted manager
        // without a facet; an answer without the field falls back to `phase: manager`.
        expect(isManagerFiler({ files_13f: true, phase: "public" }, [])).toBe(true);

        expect(isManagerFiler({ files_13f: true, phase: null }, [])).toBe(true);

        expect(isManagerFiler({ phase: "manager" }, [])).toBe(true);

        expect(isManagerFiler({ files_13f: false, phase: null }, ["10-K"])).toBe(false);

        expect(isManagerFiler(undefined, [])).toBe(false);

        const anchors = filerContextAnchors({ fund: { series: [] } as never, private_offerings: { count: 2 } as never }, true);

        expect(anchors.map(anchor => anchor.label)).toEqual(["Profile", "Fund series", "Private offerings", "13F portfolio", "Filings"]);
    });
});
