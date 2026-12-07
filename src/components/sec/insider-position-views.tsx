import type { ColumnDef } from "@tanstack/react-table";

import { useId, useMemo, useState } from "react";

import type { InsiderPositionRecord, InsiderPositionsResponse, InsiderResolvedPosition, InsiderUnresolvedPosition } from "@/lib/api/types";
import type { SecState } from "@/lib/sec/readiness";

import { OwnershipPie } from "@/components/charts/ownership-pie";
import { SecurityLink } from "@/components/sec/security-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { formatDay } from "@/lib/format";
import { loadedPositionClasses, loadedPositionDistribution } from "@/lib/sec/insider-position-distribution";

type PositionMeta = InsiderPositionsResponse["meta"];

const CHART_TITLE = "Reported share distribution";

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

function PositionChart({ rows }: { rows: ReadonlyArray<InsiderResolvedPosition> }) {
    const pickerId = useId();

    const classes = loadedPositionClasses(rows);

    const [selectedClass, setSelectedClass] = useState("");

    const securityClass = classes.find(([id]) => id === selectedClass)?.[0] ?? classes[0]?.[0];

    const { slices, total } = loadedPositionDistribution(rows, securityClass);

    return (
        <div className="min-w-0 space-y-3">
            {classes.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    <label htmlFor={pickerId}>Chart share class</label>
                    <DropdownSelect
                        id={pickerId}
                        onValueChange={setSelectedClass}
                        options={classes.map(([value, { title }]) => ({ label: title, value }))}
                        value={securityClass}
                    />
                </div>
            )}
            <OwnershipPie
                description="Percentages are based on the comparable share equivalents in the loaded table rows. Positions can have different reporting dates, and beneficial interests can overlap. Potential shares, including targets, may never be delivered."
                rows={slices.map(slice => ({ ...slice, parts: { potential: exactQuantity(slice.parts.potential), stock: exactQuantity(slice.parts.stock), target: exactQuantity(slice.parts.target), total: exactQuantity(slice.parts.total) } }))}
                scope={{ label: "the loaded positions", total: exactQuantity(total) }}
                title={CHART_TITLE}
                totalLabel="Loaded shares"
                unitLabel="chartable shares"
            />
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

    return (
        <div className="flex min-w-0 flex-col gap-5">
            {meta && (coverageUnknown
                ? <Notice badge="Unknown" title="Filing coverage could not be verified" tone="warn">These results may be incomplete.</Notice>
                : <PositionCoverage readiness={meta.readiness} singleOwner={singleOwner} />)}
            {meta && !showIssues && <PositionChart rows={resolved} />}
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
