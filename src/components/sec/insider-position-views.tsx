import type { ColumnDef } from "@tanstack/react-table";

import { useMemo, useState } from "react";

import type { InsiderPositionRecord, InsiderPositionsResponse, InsiderPositionSummary, InsiderResolvedPosition, InsiderUnresolvedPosition } from "@/lib/api/types";
import type { SecState } from "@/lib/sec/readiness";

import { OwnershipPie } from "@/components/charts/ownership-pie";
import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { formatDay } from "@/lib/format";

type PositionMeta = InsiderPositionsResponse["meta"];

const CHART_TITLE = "Reported shares and potential shares, including targets";

export function exactQuantity(value: null | string) {
    if (value === null) return "Unknown";

    const [whole, ...fraction] = value.split(".");

    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

    return [grouped, ...fraction].join(".");
}

export const positionBasis = (basis: InsiderResolvedPosition["quantity_basis"]) => {
    if (basis === "target") return "Target · Performance-based";

    return basis === "reported" ? "Reported quantity" : "Unknown quantity basis";
};

const words = (value: string) => value.replaceAll("_", " ");

const REASONS = {
    ambiguous_grant: "Ambiguous grant match",
    conflicting_correction: "Conflicting correction",
    expired_instrument: "Expired instrument",
    legacy_field_attachment_unknown: "Unclear footnote attachment",
    missing_conversion: "Missing conversion basis",
    missing_source_history: "Missing filing history",
    ownership_overlap: "Overlapping beneficial ownership",
    same_day_order_unknown: "Unclear same-day reporting order",
    source_incomplete: "Incomplete source",
    unproven_security_class: "Unverified share class",
    unproven_split_basis: "Unverified split basis",
    unsupported_exposure: "Unsupported exposure",
} satisfies Record<InsiderUnresolvedPosition["reason_codes"][number], string>;

export const positionReason = (reason: InsiderUnresolvedPosition["reason_codes"][number]) => REASONS[reason];

function PositionOwner({ owner }: { owner: InsiderPositionRecord["owner"] }) {
    return <SecurityLink security={{ cik: owner.cik }}>{owner.name ?? `CIK ${owner.cik}`}</SecurityLink>;
}

function PositionTerms({ terms }: Pick<InsiderResolvedPosition, "terms">) {
    if (!terms) return <span>—</span>;

    return (
        <div className="min-w-40 space-y-0.5 whitespace-normal">
            {terms.grant_date && <div>{`Granted ${formatDay(terms.grant_date)}`}</div>}
            {terms.vesting.map(event => (
                <div key={JSON.stringify(event)}>
                    Vests
                    {" "}
                    {formatDay(event.date)}
                    {event.quantity !== null && ` · ${exactQuantity(event.quantity)} units`}
                    {event.fraction !== null && ` · ${exactQuantity(event.fraction)} of award`}
                </div>
            ))}
            {terms.exercise_date && <div>{`Exercisable ${formatDay(terms.exercise_date)}`}</div>}
            {terms.expiration_date && <div>{`Expires ${formatDay(terms.expiration_date)}`}</div>}
            {terms.exercise_price !== null && <div>{`Exercise price ${exactQuantity(terms.exercise_price)}`}</div>}
            {terms.conversion_ratio !== null && <div>{`Conversion ratio ${exactQuantity(terms.conversion_ratio)}`}</div>}
            {terms.performance_start && <div>{`Performance starts ${formatDay(terms.performance_start)}`}</div>}
            {terms.performance_end && <div>{`Performance ends ${formatDay(terms.performance_end)}`}</div>}
            {terms.performance_condition && <div>{terms.performance_condition}</div>}
            {terms.minimum_multiplier !== null && <div>{`Minimum ${exactQuantity(terms.minimum_multiplier)}× target`}</div>}
            {terms.maximum_multiplier !== null && <div>{`Maximum ${exactQuantity(terms.maximum_multiplier)}× target`}</div>}
            <div className="text-muted-foreground capitalize">{`${words(terms.exposure)} · ${terms.settlement} settlement`}</div>
        </div>
    );
}

function positionColumns(onOpen: (row: InsiderPositionRecord) => void): Array<ColumnDef<InsiderResolvedPosition>> {
    return [
        {
            cell: ({ row: { original } }) => (
                <PositionOwner owner={original.owner} />
            ),
            header: "Insider",
            id: "owner",
        },
        {
            cell: ({ row: { original } }) => (
                <div className="min-w-32 whitespace-normal">
                    <div>{original.security_class.title}</div>
                    {original.is_derivative && <Badge variant="outline">Derivative</Badge>}
                    {original.stock_equivalent.security_class && original.stock_equivalent.security_class.id !== original.security_class.id && (
                        <div className="text-muted-foreground text-xs">{`Underlying ${original.stock_equivalent.security_class.title}`}</div>
                    )}
                </div>
            ),
            header: "Security / class",
            id: "security",
        },
        {
            cell: ({ row: { original } }) => (
                <>
                    <div>{original.account.direct_indirect === "D" ? "Direct" : original.account.direct_indirect === "I" ? "Indirect" : "Unknown form"}</div>
                    <div className="text-muted-foreground max-w-44 whitespace-normal text-xs">{original.account.description ?? (original.account.status === "unknown" ? "Account unverified" : null)}</div>
                </>
            ),
            header: "Ownership",
            id: "account",
        },
        {
            cell: ({ row: { original } }) => (
                <>
                    <div>{original.report_date ? formatDay(original.report_date) : "Unknown"}</div>
                    <div className="text-muted-foreground text-xs">{original.state === "closed" ? "Closed" : "Open"}</div>
                </>
            ),
            header: "Last reported",
            id: "report",
        },
        {
            cell: ({ row: { original } }) => (
                <div className="tabular-nums">
                    {exactQuantity(original.quantity)}
                    {original.quantity !== null && original.unit ? ` ${original.unit}` : ""}
                    <div className="text-muted-foreground text-xs">{positionBasis(original.quantity_basis)}</div>
                </div>
            ),
            header: "Reported amount",
            id: "quantity",
        },
        {
            cell: ({ row: { original: { stock_equivalent: equivalent } } }) => (
                <div className="max-w-56 min-w-32 whitespace-normal tabular-nums">
                    {equivalent.quantity !== null ? `${exactQuantity(equivalent.quantity)} shares` : "Unknown equivalent"}
                    <div className="text-muted-foreground text-xs">{equivalent.quantity_basis === "target" ? "Target share basis" : equivalent.quantity_basis === "reported" ? "Reported share basis" : "Unknown share basis"}</div>
                    {equivalent.reporting_basis_date && (
                        <div className="text-muted-foreground text-xs">{`Basis as of ${formatDay(equivalent.reporting_basis_date)}`}</div>
                    )}
                    <div className="text-muted-foreground text-xs">{equivalent.status === "eligible" ? "Chart eligible" : equivalent.status === "ineligible" ? "Excluded from chart" : "Eligibility unknown"}</div>
                    {equivalent.reasons.map(reason => <div className="text-muted-foreground text-xs" key={reason}>{positionReason(reason)}</div>)}
                </div>
            ),
            header: "Stock equivalent",
            id: "equivalent",
        },
        { cell: ({ row }) => <PositionTerms terms={row.original.terms} />, header: "Derivative terms", id: "terms" },
        {
            cell: ({ row }) => (
                <Button aria-label={`Sources for ${row.original.position_id}`} onClick={() => onOpen(row.original)} size="xs" type="button" variant="outline">Sources</Button>
            ),
            header: "",
            id: "sources",
        },
    ];
}

function chartSlice(id: string, name: string, totals: InsiderPositionSummary["totals"]) {
    return {
        id,
        name,
        parts: { potential: exactQuantity(totals.potential_stock), stock: exactQuantity(totals.stock), target: exactQuantity(totals.performance_target), total: exactQuantity(totals.combined) },
        value: Number(totals.combined),
    };
}

function PositionExclusions({ exclusions, label }: { exclusions: PositionMeta["exclusions"]; label: string }) {
    if (exclusions.length === 0) return null;

    return (
        <div className="text-muted-foreground space-y-1 text-xs">
            <p className="text-foreground font-medium">{label}</p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                {exclusions.map(exclusion => (
                    <li key={exclusion.reason}>
                        {positionReason(exclusion.reason)}
                        {" "}
                        (
                        {exclusion.position_count.toLocaleString("en-US")}
                        )
                    </li>
                ))}
            </ul>
        </div>
    );
}

const ownerKey = (cik: string) => cik.replace(/^0+(?=\d)/, "");

const chartKey = (summary: InsiderPositionSummary) => JSON.stringify([summary.issuer.cik, summary.security_class.id, summary.security_class.share_basis]);

function chartLabel(summary: InsiderPositionSummary) {
    const { share_basis, title } = summary.security_class;

    const day = share_basis?.match(/\d{4}-\d{2}-\d{2}$/)?.[0];

    return day ? `${title} · Basis as of ${formatDay(day)}` : title;
}

function PositionChart({ names, summary }: { names: ReadonlyMap<string, string>; summary: InsiderPositionSummary }) {
    const slices = summary.owners.map(({ owner, totals }) =>
        chartSlice(owner.cik, owner.name ?? names.get(ownerKey(owner.cik)) ?? "Insider name unavailable", totals));

    if (summary.other_owners.person_count > 0) {
        slices.push(chartSlice("other-owners", `Other owners (${summary.other_owners.person_count.toLocaleString("en-US")})`, summary.other_owners));
    }

    return (
        <div className="min-w-0 space-y-2">
            <p className="text-muted-foreground text-xs">
                {chartLabel(summary)}
            </p>
            <OwnershipPie
                description="Percentages show each owner’s share of the chart total. Beneficial interests can overlap. Potential shares depend on award terms and may never be delivered."
                rows={slices}
                scope={{ label: "this reporting basis", total: exactQuantity(summary.totals.combined) }}
                title={CHART_TITLE}
                totalLabel="Total on this basis"
                unitLabel="chartable shares"
            />
            <PositionExclusions exclusions={summary.exclusions} label="Excluded from this class summary" />
        </div>
    );
}

function IssueSourceSummary({ sources }: Pick<InsiderUnresolvedPosition, "sources">) {
    const latest = sources.reduce((current, source) =>
        source.report_date && source.report_date > current ? source.report_date : current, "");

    return (
        <p className="text-muted-foreground text-xs">
            {latest && `Latest linked report: ${formatDay(latest)} · `}
            {`${sources.length} filing ${sources.length === 1 ? "reference" : "references"}`}
        </p>
    );
}

function PositionCoverage({ readiness, singleOwner }: Pick<PositionMeta, "readiness"> & { singleOwner: boolean }) {
    return (
        <div className="space-y-2">
            {(readiness.status === "pending" || readiness.pending_rebuild) && (
                <Notice badge="Pending" title="Position records are being rebuilt" tone="warn">Previously reported positions can be out of date.</Notice>
            )}
            {readiness.missing_history && (singleOwner
                ? <Notice badge="Partial" title="Filing history is incomplete" tone="warn">The latest reported positions may omit earlier filings or open positions.</Notice>
                : <p className="text-muted-foreground text-xs">Filing coverage varies by insider.</p>)}
            {readiness.last_report_date && (
                <p className="text-muted-foreground text-xs">{`Latest report in this snapshot: ${formatDay(readiness.last_report_date)}. Balances can change between filings.`}</p>
            )}
        </div>
    );
}

export function InsiderPositionsView({
    coverage,
    hasNextPage,
    isFetchingNextPage,
    isGenuineEmpty,
    isLoading,
    meta,
    onLoadMore,
    onOpen,
    onToggleIssues,
    rows,
    showIssues,
    singleOwner,
}: {
    coverage: null | SecState;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isGenuineEmpty: boolean;
    isLoading: boolean;
    meta: null | PositionMeta;
    onLoadMore: () => void;
    onOpen: (row: InsiderPositionRecord) => void;
    onToggleIssues: () => void;
    rows: ReadonlyArray<InsiderPositionRecord>;
    showIssues: boolean;
    singleOwner: boolean;
}) {
    const columns = useMemo(() => positionColumns(onOpen), [onOpen]);

    const resolved = useMemo(() => rows.filter(row => row.resolution_status === "resolved"), [rows]);

    const issues = rows.filter(row => row.resolution_status === "unresolved");

    const coverageUnknown = coverage?.kind === "readiness" && coverage.status === "unknown";

    const [selectedChart, setSelectedChart] = useState("");

    const chartSummaries = meta?.summaries.filter(summary => summary.totals.position_count > 0) ?? [];

    const chartSummary = chartSummaries.find(summary => chartKey(summary) === selectedChart)
        ?? chartSummaries.reduce<InsiderPositionSummary | undefined>((best, summary) =>
            !best || summary.totals.person_count > best.totals.person_count ? summary : best, undefined);

    const ownerNames = new Map(rows.flatMap(({ owner }) => owner.name ? [[ownerKey(owner.cik), owner.name] as const] : []));

    return (
        <div className="flex min-w-0 flex-col gap-5">
            {meta && (coverageUnknown
                ? <Notice badge="Unknown" title="Filing coverage could not be verified" tone="warn">These results may be incomplete.</Notice>
                : <PositionCoverage readiness={meta.readiness} singleOwner={singleOwner} />)}
            {meta && !showIssues && (chartSummary
                ? (
                        <div className="space-y-3">
                            {chartSummaries.length > 1 && (
                                <label className="flex flex-wrap items-center gap-2 text-sm">
                                    Reporting basis
                                    <select className="bg-background rounded-md border px-2 py-1" onChange={event => setSelectedChart(event.target.value)} value={chartKey(chartSummary)}>
                                        {chartSummaries.map(summary => <option key={chartKey(summary)} value={chartKey(summary)}>{chartLabel(summary)}</option>)}
                                    </select>
                                </label>
                            )}
                            <PositionChart names={ownerNames} summary={chartSummary} />
                            <PositionExclusions exclusions={meta.exclusions} label="Excluded across the full filter" />
                        </div>
                    )
                : (
                        <Section title="Ownership chart">
                            <p className="text-muted-foreground text-sm">
                                {meta.resolved_count > 0 && meta.summaries.length === 0
                                    ? "Select an insider or share class to see an ownership chart."
                                    : "No comparable shares are available for this chart."}
                            </p>
                        </Section>
                    ))}
            {!showIssues && (
                <Section title="Latest reported positions">
                    <DataTable
                        columns={columns}
                        emptyIsGenuine={isGenuineEmpty}
                        emptyText="No positions match these filters."
                        getRowId={row => row.position_id}
                        hasNextPage={hasNextPage}
                        isFetchingNextPage={isFetchingNextPage}
                        isLoading={isLoading}
                        onLoadMore={onLoadMore}
                        operationId="listInsiderPositions"
                        rows={resolved}
                        stickyFirstColumn
                    />
                </Section>
            )}
            {meta && (meta.unresolved_count > 0 || showIssues) && (
                <div>
                    <Button aria-expanded={showIssues} onClick={onToggleIssues} size="sm" type="button" variant="outline">
                        {showIssues ? "Back to positions" : `Review ${meta.unresolved_count.toLocaleString("en-US")} unresolved matches`}
                    </Button>
                </div>
            )}
            {meta && showIssues && (
                <Section
                    description={`${meta.unresolved_count.toLocaleString("en-US")} cases. Open or closed status is unknown for these cases. They are excluded from position totals.`}
                    title="Unresolved matches"
                >
                    {issues.length === 0 && <p className="text-muted-foreground text-xs">{hasNextPage ? "Unresolved matches are on later pages." : "No unresolved matches were found."}</p>}
                    <ul className="space-y-2">
                        {issues.map(issue => (
                            <li className="flex flex-wrap items-start justify-between gap-2 border-b pb-2" key={issue.id}>
                                <div className="space-y-0.5">
                                    <div className="font-medium">
                                        <PositionOwner owner={issue.owner} />
                                        {issue.security_class && ` · ${issue.security_class.title}`}
                                    </div>
                                    <p className="text-muted-foreground text-xs">{issue.reason_codes.map(positionReason).join(", ")}</p>
                                    <IssueSourceSummary sources={issue.sources} />
                                </div>
                                <Button aria-label={`Sources for issue ${issue.id}`} onClick={() => onOpen(issue)} size="xs" type="button" variant="outline">Sources</Button>
                            </li>
                        ))}
                    </ul>
                    {hasNextPage && (
                        <Button disabled={isFetchingNextPage} onClick={onLoadMore} size="sm" type="button" variant="outline">
                            {isFetchingNextPage ? "Loading…" : "Load more"}
                        </Button>
                    )}
                </Section>
            )}
        </div>
    );
}
