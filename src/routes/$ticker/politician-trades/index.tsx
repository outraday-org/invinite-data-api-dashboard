import { createFileRoute } from "@tanstack/react-router";

import { AlertEntryPoints, ENTRY_TYPES } from "@/components/alerts/create-alert-button";
import { PoliticianTradeHistory } from "@/components/people/trade-history-views";
import { PageHeader } from "@/components/ui/page-header";
import { listState } from "@/lib/api/list-state";
import { usePoliticianTradesInfinite } from "@/lib/api/people-trades-queries";
import { tickerHead } from "@/lib/layout";

export const Route = createFileRoute("/$ticker/politician-trades/")({
    component: PoliticianTradesPage,
    head: ({ params }) => tickerHead(params.ticker, "Politician trades"),
});

export const TICKER_POLITICIAN_TRADES_PAGE = 50;

/**
 * Trades of members of Congress in this company (`GET /v1/politician-trades?company=`, STOCK Act reports), newest filed
 * first, with the returns after each trade; every member's name opens their profile (`/politicians/$politician`).
 */
function PoliticianTradesPage() {
    const { ticker } = Route.useParams();

    const trades = usePoliticianTradesInfinite({ company: ticker, limit: TICKER_POLITICIAN_TRADES_PAGE, sort: "-filed_at" });

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                actions={<AlertEntryPoints symbol={ticker} types={ENTRY_TYPES.politicians} />}
                description="Trades of members of Congress in this company, from their public financial disclosures, newest filed first."
                title="Politician trades"
            />
            <PoliticianTradeHistory scope={ticker} state={listState(trades)} subject="politician" />
        </div>
    );
}
