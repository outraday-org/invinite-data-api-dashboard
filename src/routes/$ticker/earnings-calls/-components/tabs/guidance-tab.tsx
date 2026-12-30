import * as React from "react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { guidanceHistoryMetric, guidanceMetricLabel } from "@/lib/earnings/labels";
import { callHistoryCompany } from "@/lib/instruments";
import { useApiKeyStore } from "@/lib/stores/api-key-store";

import type { CallTabProps } from "../call-tabs";
import type { GuidanceHistoryTarget } from "./guidance-history-panel";

import { GuidanceHistoryPanel } from "./guidance-history-panel";
import { GuidanceTable } from "./guidance-table";
import { KpiHistoryPanel } from "./kpi-history-panel";
import { KpiTable } from "./kpi-table";

type Kind = "guidance" | "kpi";

/**
 * Guidance & KPIs tab: forward guidance (consolidated items with citations and a per-metric
 * history) or every reported KPI with its SEC filing link and a per-KPI history across the company's calls
 * (`/v1/guidance?event=` | `/v1/kpis?event=`; histories `/v1/guidance?company=` | `/v1/kpis?company=&metric=`).
 */
export function GuidanceTab({ event, eventId, historicalTicker }: CallTabProps) {
    const [kind, setKind] = React.useState<Kind>("guidance");

    const keyStamp = useApiKeyStore(state => state.apiKeyUpdatedAt);

    const [history, setHistory] = React.useState<null | { eventId: string; keyStamp: number; target: GuidanceHistoryTarget }>(null);

    const visibleHistory = history?.eventId === eventId && history.keyStamp === keyStamp ? history.target : null;

    if (history && !visibleHistory) setHistory(null);

    const [kpiHistory, setKpiHistory] = React.useState<null | string>(null);

    return (
        <div className="flex flex-col gap-3">
            <Tabs onValueChange={value => setKind(value as Kind)} value={kind}>
                <TabsList>
                    <TabsTrigger value="guidance">Guidance</TabsTrigger>
                    <TabsTrigger value="kpi">KPIs</TabsTrigger>
                </TabsList>
            </Tabs>

            {kind === "guidance"
                ? (
                        <GuidanceTable
                            eventId={eventId}
                            // Only a canonical metric has a history (the table offers no click otherwise).
                            onMetricClick={item => guidanceHistoryMetric(item) && setHistory({
                                eventId,
                                keyStamp,
                                target: {
                                    basis: item.basis,
                                    currency: item.currency,
                                    label: guidanceMetricLabel(item),
                                    metric: guidanceHistoryMetric(item) ?? "",
                                    periodKind: item.period_kind,
                                    periodLabel: item.period_label,
                                    statementKind: item.statement_kind,
                                    unit: item.unit,
                                },
                            })}
                        />
                    )
                : <KpiTable eventId={eventId} onMetricClick={setKpiHistory} />}

            <GuidanceHistoryPanel company={callHistoryCompany(event, historicalTicker)} historicalTicker={historicalTicker} onClose={() => setHistory(null)} target={visibleHistory} />
            <KpiHistoryPanel company={callHistoryCompany(event, historicalTicker)} historicalTicker={historicalTicker} metric={kpiHistory} onClose={() => setKpiHistory(null)} />
        </div>
    );
}
