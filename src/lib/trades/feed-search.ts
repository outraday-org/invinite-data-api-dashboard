import { z } from "zod";

import type { InsiderTradesSubscribeOptions, PoliticianTradesSubscribeOptions } from "@/lib/live/ws-frames";

import { joinCompanyList, parseCompanyList } from "@/lib/company-list";
import { optionalCompanyList, optionalEnum, optionalFlag } from "@/lib/url-state";

export const FEED_TABS = ["all", "insiders", "politicians"] as const;

export type FeedTab = (typeof FEED_TABS)[number];

/** Side filter values of the feed: buy / sell fit both families; the other two are politician sides. */
export const FEED_SIDES = ["buy", "sell", "sale_partial", "exchange"] as const;

export type FeedSide = (typeof FEED_SIDES)[number];

/** `?tab=` (default All), `?company=` (tickers / CIKs), `?side=`, `?chamber=` (politicians), `?live=false` (off) / `?live=true`. */
export const tradesFeedSearchSchema = z.object({
    chamber: optionalEnum(["house", "senate"]),
    company: optionalCompanyList(),
    live: optionalFlag(),
    side: optionalEnum(FEED_SIDES),
    tab: optionalEnum(["insiders", "politicians"]),
});

export type TradesFeedSearch = z.infer<typeof tradesFeedSearchSchema>;

export const feedTabOf = (search: Pick<TradesFeedSearch, "tab">): FeedTab => search.tab ?? "all";

/** The side options a tab offers: both families share buy / sell; partial sales and exchanges exist for politicians only. */
export const sideOptionsFor = (tab: FeedTab): ReadonlyArray<{ label: string; value: "all" | FeedSide }> => [
    { label: "Any side", value: "all" },
    { label: "Buy", value: "buy" },
    { label: "Sell", value: "sell" },
    ...(tab === "politicians" ? [{ label: "Partial sale", value: "sale_partial" as const }, { label: "Exchange", value: "exchange" as const }] : []),
];

const INSIDER_SIDE: Record<FeedSide, "buy" | "sell" | undefined> = { buy: "buy", exchange: undefined, sale_partial: undefined, sell: "sell" };

const POLITICIAN_SIDE: Record<FeedSide, "exchange" | "purchase" | "sale" | "sale_partial"> = { buy: "purchase", exchange: "exchange", sale_partial: "sale_partial", sell: "sale" };

/** The two list requests of a search: which source is read (the tab) and with which filters. */
export function feedRequests(search: TradesFeedSearch) {
    const tab = feedTabOf(search);

    const company = joinCompanyList(parseCompanyList(search.company));

    return {
        insiders: { company, enabled: tab !== "politicians" && !(search.side && INSIDER_SIDE[search.side] === undefined), side: search.side ? INSIDER_SIDE[search.side] : undefined },
        politicians: { chamber: search.chamber, company, enabled: tab !== "insiders", side: search.side ? POLITICIAN_SIDE[search.side] : undefined },
    };
}

/** What the socket filters: the same company / side / chamber as the lists; a channel the tab does not read is not subscribed. */
export function liveSubscriptions(search: TradesFeedSearch): { insiders: InsiderTradesSubscribeOptions | null; politicians: null | PoliticianTradesSubscribeOptions } {
    const requests = feedRequests(search);

    const company = parseCompanyList(search.company);

    return {
        insiders: requests.insiders.enabled ? { company, side: requests.insiders.side } : null,
        politicians: requests.politicians.enabled ? { chamber: search.chamber, company, side: requests.politicians.side } : null,
    };
}
