import type { TraderKind } from "@/components/people/trader-link";
import type { V2PersonPortfolio } from "@/lib/api/types";

import { EstimatedNote, PersonResolutionState } from "@/components/people/person-views";
import { AllocationDonut } from "@/components/portfolio/allocation-donut";
import { PositionsList } from "@/components/portfolio/positions-list";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { percent } from "@/lib/earnings/labels";
import { formatDay, formatNumber } from "@/lib/format";

/**
 * The Allocation tab of a person (pure): the date picker (`as_of=`: the portfolio valued at any date within the data),
 * the dates the read used, what the portfolio covers, the sector donut and the positions with weights. A politician's
 * view is an estimate from the filed ranges and says so (`estimated`).
 */
export function PortfolioPanel({ asOf, error, isLoading, kind, onAsOf, portfolio }: {
    asOf: string | undefined;
    error: unknown;
    isLoading: boolean;
    kind: TraderKind;
    onAsOf: (asOf: string | undefined) => void;
    portfolio: null | V2PersonPortfolio;
}) {
    if (error) return <PersonResolutionState error={error} kind={kind} />;

    const resolved = portfolio?.meta.as_of_resolved;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <div className="flex flex-col gap-1">
                    <Label htmlFor="portfolio-as-of">Valued at</Label>
                    <DateInput className="w-44" id="portfolio-as-of" onValueCommit={value => onAsOf(value || undefined)} value={asOf ?? ""} />
                </div>
                {asOf !== undefined && <button className="text-muted-foreground text-xs underline-offset-4 hover:underline" onClick={() => onAsOf(undefined)} type="button">Latest</button>}
                {portfolio && resolved && (
                    <p className="text-muted-foreground text-xs" data-testid="portfolio-as-of">
                        {`Portfolio of ${formatDay(portfolio.as_of)}`}
                        {resolved.close_date && ` · priced at the ${formatDay(resolved.close_date)} close`}
                        {resolved.requested && resolved.snapshot_date && resolved.requested !== resolved.snapshot_date && ` · latest disclosure on or before ${formatDay(resolved.requested)}: ${formatDay(resolved.snapshot_date)}`}
                    </p>
                )}
            </div>
            {isLoading && !portfolio && <Skeleton className="h-48 w-full" />}
            {portfolio && (
                <>
                    {portfolio.estimated && <EstimatedNote method={portfolio.method} />}
                    <p className="text-muted-foreground max-w-[80ch] text-xs">
                        {portfolio.coverage.statement}
                        {` ${formatNumber(portfolio.coverage.positions_priced)} of ${formatNumber(portfolio.coverage.positions_total)} positions are priced`}
                        {portfolio.coverage.priced_weight !== null && ` (${percent(portfolio.coverage.priced_weight, 0)} of the weight)`}
                        .
                    </p>
                    <AllocationDonut sectors={portfolio.sectors} />
                    <PositionsList estimated={portfolio.estimated} isLoading={isLoading} positions={portfolio.positions} />
                </>
            )}
        </div>
    );
}
