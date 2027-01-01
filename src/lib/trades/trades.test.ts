import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { V2InsiderTrade, V2PoliticianTrade } from "@/lib/api/types";

import { compareFeed, feedKey, mergeFeed, withLiveRows } from "./feed";
import { feedRequests, liveSubscriptions, sideOptionsFor, tradesFeedSearchSchema } from "./feed-search";
import { formatReturn, insiderStance, politicianStance, returnsAt, returnTone } from "./returns";
import { INSIDERS_SORTS, isRankingSort, POLITICIANS_SORTS, rankingColumnLabel } from "./sorts";

const spec = JSON.parse(readFileSync(new URL("../../../openapi.json", import.meta.url), "utf8")) as { paths: Record<string, { get: { parameters: unknown } }> };

const insider = (id: string, filedAt: string): V2InsiderTrade => ({ coding_code: "P", filed_at: filedAt, id, kind: "purchase" }) as V2InsiderTrade;

const politician = (id: string, filedAt: string): V2PoliticianTrade => ({ filed_at: filedAt, id, side: "purchase" }) as V2PoliticianTrade;

describe("the Trades feed merge", () => {
    it("merges the two sources newest filed first: the day, then an insider's instant, a politician's row after the insiders of its day", () => {
        const { hiddenCount, rows } = mergeFeed(
            { hasMore: false, rows: [insider("i1", "2026-12-10T21:00:00.000Z"), insider("i2", "2026-12-09T15:00:00.000Z"), insider("i3", "2026-12-10T09:00:00.000Z")] },
            { hasMore: false, rows: [politician("p1", "2026-12-10"), politician("p2", "2026-12-11")] },
        );

        expect(rows.map(feedKey)).toEqual(["politician:p2", "insider:i1", "insider:i3", "politician:p1", "insider:i2"]);

        expect(hiddenCount).toBe(0);
    });

    it("hides rows older than the oldest day a source with more pages has read, until it loads on", () => {
        const { hiddenCount, rows } = mergeFeed(
            { hasMore: true, rows: [insider("i1", "2026-12-10T10:00:00.000Z"), insider("i2", "2026-12-09T10:00:00.000Z")] },
            { hasMore: false, rows: [politician("p1", "2026-12-10"), politician("p2", "2026-12-01"), politician("p3", "2026-11-20")] },
        );

        // The insider source (more pages) has read back to Dec 9: a politician row of Dec 1 cannot be placed yet.
        expect(rows.map(feedKey)).toEqual(["insider:i1", "politician:p1", "insider:i2"]);

        expect(hiddenCount).toBe(2);
    });

    it("keeps one row per kind and id: a live row the page already holds is shown once, at the live position", () => {
        const loaded = mergeFeed({ hasMore: false, rows: [insider("i1", "2026-12-10T10:00:00.000Z")] }, { hasMore: false, rows: [politician("p1", "2026-12-09")] }).rows;

        const live = [{ kind: "politician", row: politician("p2", "2026-12-11") }, { kind: "insider", row: insider("i1", "2026-12-10T10:00:00.000Z") }] as const;

        expect(withLiveRows(live, loaded).map(feedKey)).toEqual(["politician:p2", "insider:i1", "politician:p1"]);

        // An insider and a politician row may share an id: kinds never collide.
        expect(feedKey({ kind: "insider", row: insider("7", "2026-12-10T10:00:00.000Z") })).not.toBe(feedKey({ kind: "politician", row: politician("7", "2026-12-10") }));

        expect(compareFeed({ kind: "insider", row: insider("a", "2026-12-10T10:00:00.000Z") }, { kind: "insider", row: insider("a", "2026-12-10T10:00:00.000Z") })).toBe(0);
    });
});

describe("the Trades feed's requests and live subscriptions", () => {
    it("All reads both sources with one company list; a politician-only side leaves the insider source out", () => {
        const search = tradesFeedSearchSchema.parse({ company: "aapl,msft", side: "buy" });

        expect(feedRequests(search)).toEqual({
            insiders: { company: "AAPL,MSFT", enabled: true, kind: "purchase" },
            politicians: { chamber: undefined, company: "AAPL,MSFT", enabled: true, side: "purchase" },
        });

        const partial = feedRequests(tradesFeedSearchSchema.parse({ side: "sale_partial" }));

        expect(partial.insiders.enabled).toBe(false);

        expect(partial.politicians).toMatchObject({ enabled: true, side: "sale_partial" });
    });

    it("a tab reads and subscribes its own channel only; the chamber filters politicians", () => {
        expect(liveSubscriptions(tradesFeedSearchSchema.parse({ tab: "insiders" }))).toEqual({ insiders: { company: [], side: undefined }, politicians: null });

        expect(liveSubscriptions(tradesFeedSearchSchema.parse({ chamber: "senate", company: "NVDA", tab: "politicians" }))).toEqual({
            insiders: null,
            politicians: { chamber: "senate", company: ["NVDA"], side: undefined },
        });

        expect(sideOptionsFor("all").map(option => option.value)).toEqual(["all", "buy", "sell"]);

        expect(sideOptionsFor("politicians").map(option => option.value)).toEqual(["all", "buy", "sell", "sale_partial", "exchange"]);
    });
});

describe("returns after a trade", () => {
    it("a purchase is green when the price rose, a sale when it FELL; no reading = no colour", () => {
        expect(returnTone(0.05, "purchase")).toBe("good");

        expect(returnTone(-0.05, "purchase")).toBe("bad");

        expect(returnTone(-0.05, "sale")).toBe("good");

        expect(returnTone(0.05, "sale")).toBe("bad");

        expect(returnTone(0, "sale")).toBe("flat");

        expect(returnTone(0.05, null)).toBeNull();

        expect(returnTone(null, "purchase")).toBeNull();
    });

    it("formats signed percentages and reads the stance of a trade", () => {
        expect(formatReturn(0.0421)).toBe("+4.2%");

        expect(formatReturn(-0.013)).toBe("−1.3%");

        expect(formatReturn(0)).toBe("0.0%");

        expect(formatReturn(null)).toBe("—");

        expect(politicianStance("purchase")).toBe("purchase");

        expect(politicianStance("sale_partial")).toBe("sale");

        expect(politicianStance("exchange")).toBeNull();

        expect(insiderStance({ coding_code: "P" })).toBe("purchase");

        expect(insiderStance({ coding_code: "S" })).toBe("sale");

        expect(insiderStance({ coding_code: "A" })).toBeNull();
    });

    it("reads one horizon of returns_after; none = all null", () => {
        const horizons = (value: number) => ({ m1: value, m3: value * 3, m6: value * 6, y1: value * 12 });

        const returns = { basis_symbol: "AAPL", benchmark: "SPY" as const, excess_from_filed_date: horizons(0.001), excess_from_trade_date: horizons(0.002), from_filed_date: horizons(0.01), from_trade_date: horizons(0.02) };

        expect(returnsAt(returns, "m3")).toEqual({ excessFiled: 0.003, excessTrade: 0.006, fromFiled: 0.03, fromTrade: 0.06 });

        expect(returnsAt(null, "m3")).toEqual({ excessFiled: null, excessTrade: null, fromFiled: null, fromTrade: null });
    });
});

describe("directory sorts", () => {
    it("lists the ranking sorts of the contract's enum, ascending and descending", () => {
        const sortEnum = (path: string) => {
            const parameters = spec.paths[path].get.parameters as Array<{ name: string; schema: { enum?: Array<string> } }>;

            return parameters.find(parameter => parameter.name === "sort")?.schema.enum ?? [];
        };

        expect([...POLITICIANS_SORTS].sort()).toEqual([...sortEnum("/v1/politicians")].sort());

        expect([...INSIDERS_SORTS].sort()).toEqual([...sortEnum("/v1/insiders")].sort());

        expect(POLITICIANS_SORTS).toContain("-excess_m3_filed");

        expect(INSIDERS_SORTS).toContain("hit_rate_y1_trade");

        expect(isRankingSort("-excess_m3_filed")).toBe(true);

        expect(isRankingSort("name")).toBe(false);

        expect(rankingColumnLabel("-excess_m3_filed")).toBe("Avg excess vs SPY · 3M from filing");

        expect(rankingColumnLabel("hit_rate_y1_trade")).toBe("Hit rate · 1Y from trade");

        expect(rankingColumnLabel("name")).toBeNull();
    });
});
