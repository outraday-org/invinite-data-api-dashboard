import type { ResearchCoverage } from "@/lib/api/research-candidate/types";
import type { V2MetaSource } from "@/lib/api/types";

import { Badge } from "@/components/ui/badge";
import { formatDay, formatInstant } from "@/lib/format";
import { latestProcessedFilingText } from "@/lib/sec/readiness";
import { metaSourceParts, toMetaSource } from "@/lib/sec/source";

const COVERAGE_LABELS: Record<ResearchCoverage["state"], string> = {
    complete: "Complete",
    partial: "Partial",
    pending: "Pending",
};

/** The page metadata of a v2 SEC list worth showing (holdings add `pinned_at` / `counting`). */
export type V2SecMeta = {
    counting?: null | string;
    coverage?: ResearchCoverage;
    pinned_at?: null | string;
    source?: V2MetaSource;
};

/**
 * One line of a v2 SEC answer's provenance: the coverage state (+ `through`), the research snapshot (`pinned_at`),
 * the documented counting rule and `meta.source`. Renders nothing when the answer states none of them.
 */
export function V2MetaLine({ hideCoverageState = false, meta }: { hideCoverageState?: boolean; meta: undefined | V2SecMeta }) {
    if (!meta) return null;

    const sourceParts = metaSourceParts(toMetaSource(meta.source));

    const { counting, coverage } = meta;

    const pinnedAt = meta.pinned_at;

    const latestFiling = latestProcessedFilingText(coverage?.latest_processed_filing_date);

    if ((!coverage || hideCoverageState) && !latestFiling && !pinnedAt && !counting && sourceParts.length === 0) return null;

    return (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-testid="v2-meta-line">
            {coverage && !hideCoverageState && (
                <span className="inline-flex items-center gap-1">
                    <Badge variant={coverage.state === "complete" ? "secondary" : "outline"}>{COVERAGE_LABELS[coverage.state]}</Badge>
                    {coverage.through && <span>{`through ${formatDay(coverage.through)}`}</span>}
                </span>
            )}
            {latestFiling && <span>{latestFiling}</span>}
            {pinnedAt && <span>{`Snapshot ${formatInstant(pinnedAt)}`}</span>}
            {counting && <span title="How positions are counted">{counting}</span>}
            {sourceParts.map(part => <span key={part}>{part}</span>)}
        </div>
    );
}
