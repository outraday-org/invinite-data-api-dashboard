import type { StatementFlowView } from "@/lib/financials/flow/statement-view";

import { Notice } from "@/components/ui/notice";
import { DERIVED_FLOW_NOTE, UNKNOWN_FLOW_NOTE } from "@/lib/financials/flow/statement-view";
import { formatMoney } from "@/lib/format";

/** Real selected totals, not proportional bars or an invented sum of suppressed parts. */
export function FlowTotalsOnly({ currency, view }: { currency: string; view: Extract<StatementFlowView, { kind: "totals-only" }> }) {
    return (
        <section aria-label="Statement totals only" className="space-y-4" data-slot="flow-totals-only">
            <Notice title="Statement totals only">
                {view.reason === "derived" ? DERIVED_FLOW_NOTE : UNKNOWN_FLOW_NOTE}
            </Notice>
            <dl className="grid gap-4 sm:grid-cols-2">
                {view.totals.map(total => (
                    <div className="bg-card text-card-foreground rounded-lg border p-4" key={total.key}>
                        <dt className="text-muted-foreground text-sm">{total.label}</dt>
                        <dd className="mt-1 text-xl tabular-nums">{formatMoney(total.value, { currency })}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
