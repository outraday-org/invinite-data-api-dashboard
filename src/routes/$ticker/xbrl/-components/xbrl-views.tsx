import type { ColumnDef } from "@tanstack/react-table";

import { Link } from "@tanstack/react-router";
import { ArrowLeftRight, ExternalLink, FileText, X } from "lucide-react";

import type { ListState } from "@/lib/api/list-state";
import type {
    V2NoteDetailResponse,
    V2NoteDiffChange,
    V2NoteDiffResponse,
    V2NoteLevel,
    V2NotesResponse,
    V2NoteTopicEntry,
    V2XbrlConcept,
    V2XbrlConceptsResponse,
    V2XbrlDuration,
    V2XbrlFact,
    V2XbrlFactsResponse,
    V2XbrlNote,
} from "@/lib/api/types";

import { SafeMarkdown } from "@/components/sec/safe-markdown";
import { SecListFrame } from "@/components/sec/sec-list-frame";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { right } from "@/components/ui/data-table";
import { FilterSelect } from "@/components/ui/filter-select";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DASH, formatDay, formatNumber } from "@/lib/format";
import { dimensionsText, factPeriodText } from "@/routes/filings/-components/filing-detail-views";

const linkClass = "text-primary inline-flex items-center gap-1 underline-offset-4 hover:underline";

export const DURATION_LABELS: Record<V2XbrlDuration, string> = {
    half_year: "Half year",
    instant: "Instant",
    nine_months: "9 months",
    other: "Other",
    quarter: "Quarter",
    year: "Year",
};

export const NOTE_LEVEL_LABELS: Record<V2NoteLevel, string> = {
    cover: "Cover",
    detail: "Detail",
    note: "Note",
    policy: "Policy",
    statement: "Statement",
    table: "Table",
};

/**
 * Exact raw XBRL fact display: prefers `value_text` verbatim (never rounding through lossy IEEE-754 `Number`
 * formatting), then formatted numeric `value`, then short text preview, else `nil`.
 */
export function xbrlFactValueText(fact: Pick<V2XbrlFact, "text" | "value" | "value_text">): string {
    if (fact.value_text !== null && fact.value_text !== "") return fact.value_text;

    if (fact.value !== null) return formatNumber(fact.value, { maximumFractionDigits: 6 });

    if (fact.text !== null && fact.text !== "") {
        return fact.text.length > 120 ? `${fact.text.slice(0, 120)}…` : fact.text;
    }

    return "nil";
}

function MissingAccessionsNotice({ accessions }: { accessions: ReadonlyArray<string> | undefined }) {
    if (!accessions || accessions.length === 0) return null;

    return (
        <Notice badge="Partial pack" title={`${accessions.length} recent filing${accessions.length === 1 ? "" : "s"} not yet included`} tone="warn">
            {`Not yet in the company pack: ${accessions.join(", ")}.`}
        </Notice>
    );
}

// ── Concepts ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function XbrlConceptsView({
    company,
    onSelectConcept,
    state,
}: {
    company: string;
    onSelectConcept: (concept: V2XbrlConcept) => void;
    state: ListState<V2XbrlConceptsResponse>;
}) {
    const missingAccessions = state.pages.at(0)?.meta.missing_accessions;

    const columns: Array<ColumnDef<V2XbrlConcept>> = [
        {
            cell: ({ row }) => (
                <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            className="text-primary cursor-pointer text-left font-medium break-all hover:underline"
                            onClick={() => onSelectConcept(row.original)}
                            type="button"
                        >
                            {row.original.concept}
                        </button>
                        <Badge variant={row.original.kind === "numeric" ? "secondary" : "outline"}>{row.original.kind}</Badge>
                        {row.original.is_custom && <Badge variant="outline">Custom</Badge>}
                    </div>
                    {row.original.label && <span className="text-muted-foreground text-xs">{row.original.label}</span>}
                </div>
            ),
            header: "Concept",
            id: "concept",
        },
        { cell: ({ row }) => right(formatNumber(row.original.fact_count)), header: () => <div className="text-right">Facts</div>, id: "facts" },
        { cell: ({ row }) => right(formatNumber(row.original.filing_count)), header: () => <div className="text-right">Filings</div>, id: "filings" },
        {
            cell: ({ row }) => (
                <span className="text-muted-foreground text-xs">
                    {row.original.units.length > 0 ? row.original.units.join(", ") : DASH}
                </span>
            ),
            header: "Units",
            id: "units",
        },
        {
            cell: ({ row }) => (
                <span className="text-muted-foreground text-xs break-all">
                    {row.original.axes.length > 0 ? row.original.axes.join(", ") : "Consolidated only"}
                </span>
            ),
            header: "Axes",
            id: "axes",
        },
        {
            cell: ({ row }) => (
                <span className="tabular-nums whitespace-nowrap">
                    {`${formatDay(row.original.first_period_end)} – ${formatDay(row.original.last_period_end)}`}
                </span>
            ),
            header: "Periods",
            id: "periods",
        },
        {
            cell: ({ row }) => <span className="tabular-nums whitespace-nowrap">{formatDay(row.original.last_filed)}</span>,
            header: "Last filed",
            id: "last_filed",
        },
    ];

    return (
        <SecListFrame<V2XbrlConcept>
            columns={columns}
            emptyText="No XBRL concepts match these filters."
            errorTitle="Failed to load XBRL concepts"
            exportConfig={{ dataset: "xbrl-concepts", scope: company }}
            note={<MissingAccessionsNotice accessions={missingAccessions} />}
            operationId="listXbrlConcepts"
            state={state}
        />
    );
}

// ── Fact History ─────────────────────────────────────────────────────────────────────────────────────────────────

const XBRL_FACT_COLUMNS: Array<ColumnDef<V2XbrlFact>> = [
    {
        cell: ({ row }) => (
            <div className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium break-all">{row.original.concept}</span>
                    {row.original.is_custom && <Badge variant="outline">Custom</Badge>}
                </div>
                {row.original.label && <span className="text-muted-foreground text-xs">{row.original.label}</span>}
            </div>
        ),
        header: "Concept",
        id: "concept",
    },
    {
        cell: ({ row }) => (
            <div className="flex flex-col items-end gap-0.5">
                <span className="font-mono text-xs tabular-nums">{xbrlFactValueText(row.original)}</span>
                {row.original.is_exact && row.original.value_text && (
                    <span className="text-muted-foreground text-[11px]">Exact</span>
                )}
            </div>
        ),
        header: () => <div className="text-right">Value</div>,
        id: "value",
    },
    { cell: ({ row }) => row.original.unit ?? DASH, header: "Unit", id: "unit" },
    { cell: ({ row }) => right(row.original.decimals === null ? DASH : String(row.original.decimals)), header: () => <div className="text-right">Decimals</div>, id: "decimals" },
    {
        cell: ({ row }) => (
            <div className="flex flex-col gap-0.5">
                <span className="tabular-nums whitespace-nowrap">{factPeriodText(row.original)}</span>
                <span className="text-muted-foreground text-xs">{DURATION_LABELS[row.original.duration]}</span>
            </div>
        ),
        header: "Period",
        id: "period",
    },
    {
        cell: ({ row }) => (
            <span className="text-muted-foreground text-xs">{dimensionsText(row.original.dimensions) || "Consolidated"}</span>
        ),
        header: "Dimensions",
        id: "dimensions",
    },
    {
        cell: ({ row }) => (
            <div className="flex flex-col gap-0.5">
                <Link className={linkClass} params={{ accession: row.original.accession }} to="/filings/$accession">
                    {row.original.form}
                </Link>
                <span className="text-muted-foreground text-xs tabular-nums">{formatDay(row.original.filing_date)}</span>
            </div>
        ),
        header: "Filing",
        id: "filing",
    },
];

export function XbrlFactsView({
    company,
    state,
}: {
    company: string;
    state: ListState<V2XbrlFactsResponse>;
}) {
    const firstMeta = state.pages.at(0)?.meta;

    const unknownConcepts = firstMeta?.unknown_concepts;

    const missingAccessions = firstMeta?.missing_accessions;

    const note = (
        <div className="flex flex-col gap-2">
            <MissingAccessionsNotice accessions={missingAccessions} />
            {unknownConcepts && unknownConcepts.length > 0 && (
                <Notice badge="Unknown concepts" title="Some requested concepts were not found for this company" tone="warn">
                    {unknownConcepts.join(", ")}
                </Notice>
            )}
            {firstMeta?.basis === "as_filed" && (
                <div className="text-muted-foreground text-xs">
                    {`Basis: as filed (unadjusted for splits)${firstMeta.select ? ` · Selection: ${firstMeta.select}` : ""}.`}
                </div>
            )}
        </div>
    );

    return (
        <SecListFrame<V2XbrlFact>
            columns={XBRL_FACT_COLUMNS}
            emptyText="No raw XBRL facts match these filters."
            errorTitle="Failed to load raw XBRL facts"
            exportConfig={{ dataset: "xbrl-facts", scope: company }}
            note={note}
            operationId="listXbrlFacts"
            state={state}
        />
    );
}

// ── Notes & Diff ─────────────────────────────────────────────────────────────────────────────────────────────────

const NOTE_DETAIL_PREVIEW = 12000;

export function XbrlNotesView({
    company,
    onCompareNote,
    onOpenNote,
    selectedNoteId,
    selectedTopic,
    state,
}: {
    company: string;
    onCompareNote: (note: V2XbrlNote) => void;
    onOpenNote: (note: V2XbrlNote) => void;
    selectedNoteId: null | string;
    selectedTopic: null | V2NoteTopicEntry;
    state: ListState<V2NotesResponse>;
}) {
    const missingAccessions = state.pages.at(0)?.meta.missing_accessions;

    const columns: Array<ColumnDef<V2XbrlNote>> = [
        {
            cell: ({ row }) => (
                <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            aria-pressed={selectedNoteId === row.original.note_id}
                            className="text-primary cursor-pointer text-left font-medium hover:underline"
                            onClick={() => onOpenNote(row.original)}
                            type="button"
                        >
                            {row.original.title ?? row.original.concept}
                        </button>
                        {row.original.level && <Badge variant="secondary">{NOTE_LEVEL_LABELS[row.original.level]}</Badge>}
                        {row.original.is_custom && <Badge variant="outline">Custom</Badge>}
                    </div>
                    <span className="text-muted-foreground font-mono text-xs break-all">{row.original.concept}</span>
                </div>
            ),
            header: "Note",
            id: "note",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-wrap gap-1">
                    {row.original.topics.length > 0
                        ? row.original.topics.map(topic => <Badge key={topic} variant="outline">{topic}</Badge>)
                        : <span className="text-muted-foreground text-xs">{DASH}</span>}
                </div>
            ),
            header: "Topics",
            id: "topics",
        },
        {
            cell: ({ row }) => <span className="tabular-nums whitespace-nowrap">{formatDay(row.original.period_end)}</span>,
            header: "Period end",
            id: "period_end",
        },
        {
            cell: ({ row }) => (
                <div className="flex flex-col gap-0.5">
                    <Link className={linkClass} params={{ accession: row.original.accession }} to="/filings/$accession">
                        {row.original.form}
                    </Link>
                    <span className="text-muted-foreground text-xs tabular-nums">{formatDay(row.original.filing_date)}</span>
                </div>
            ),
            header: "Filing",
            id: "filing",
        },
        {
            cell: ({ row }) => right(`${formatNumber(row.original.characters)} chars`),
            header: () => <div className="text-right">Size</div>,
            id: "characters",
        },
        {
            cell: ({ row }) => (
                <div className="flex items-center justify-end gap-1">
                    <Button onClick={() => onOpenNote(row.original)} size="xs" type="button" variant="ghost">
                        <FileText className="size-3.5" />
                        Read
                    </Button>
                    <Button onClick={() => onCompareNote(row.original)} size="xs" type="button" variant="ghost">
                        <ArrowLeftRight className="size-3.5" />
                        Compare
                    </Button>
                </div>
            ),
            header: () => <div className="text-right">Actions</div>,
            id: "actions",
        },
    ];

    const note = (
        <div className="flex flex-col gap-2">
            {selectedTopic?.caveat && (
                <Notice badge="Topic caveat" title={`${selectedTopic.label} coverage caveat`} tone="warn">
                    {selectedTopic.caveat}
                </Notice>
            )}
            <MissingAccessionsNotice accessions={missingAccessions} />
        </div>
    );

    return (
        <SecListFrame<V2XbrlNote>
            columns={columns}
            emptyText="No filing notes match these filters."
            errorTitle="Failed to load filing notes"
            exportConfig={{ dataset: "xbrl-notes", scope: company }}
            note={note}
            operationId="listNotes"
            state={state}
        />
    );
}

/** Reader panel for a single XBRL note (`GET /v1/notes/{note_id}`). */
export function XbrlNoteDetailView({
    data,
    error,
    isLoading,
    onClose,
    onCompare,
}: {
    data: null | V2NoteDetailResponse;
    error: unknown;
    isLoading: boolean;
    onClose: () => void;
    onCompare: (noteId: string) => void;
}) {
    if (error) {
        return (
            <Section
                actions={(
                    <Button onClick={onClose} size="sm" type="button" variant="ghost">
                        <X />
                        Close
                    </Button>
                )}
                title="Note"
            >
                <SecReadinessNotice error={error} operationId="getNote" title="Failed to load note" />
            </Section>
        );
    }

    if (isLoading && !data) return <Skeleton className="h-40 w-full" />;

    if (!data) return null;

    return (
        <Section
            actions={(
                <>
                    <Button onClick={() => onCompare(data.note_id)} size="sm" type="button" variant="outline">
                        <ArrowLeftRight className="size-3.5" />
                        Compare with prior
                    </Button>
                    <Button onClick={onClose} size="sm" type="button" variant="ghost">
                        <X />
                        Close
                    </Button>
                </>
            )}
            description={(
                <span className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono break-all">{data.concept}</span>
                    {data.level && <Badge variant="secondary">{NOTE_LEVEL_LABELS[data.level]}</Badge>}
                    {data.is_custom && <Badge variant="outline">Custom</Badge>}
                    <span>{`${data.form} · Filed ${formatDay(data.filing_date)}`}</span>
                    {data.period_end && <span>{`Period end ${formatDay(data.period_end)}`}</span>}
                    <span>{`${formatNumber(data.characters)} chars`}</span>
                    <Link className={linkClass} params={{ accession: data.accession }} to="/filings/$accession">
                        Open filing
                    </Link>
                    {data.source_url?.startsWith("https://www.sec.gov/") && (
                        <a className={linkClass} href={data.source_url} rel="noopener noreferrer" target="_blank">
                            EDGAR source
                            <ExternalLink className="size-3" />
                        </a>
                    )}
                </span>
            )}
            title={data.title ?? data.concept}
        >
            <SafeMarkdown previewChars={NOTE_DETAIL_PREVIEW} text={data.text} />
        </Section>
    );
}

const CHANGE_BADGE: Record<V2NoteDiffChange["op"], { label: string; variant: "default" | "destructive" | "outline" | "secondary" }> = {
    added: { label: "Added", variant: "secondary" },
    changed: { label: "Changed", variant: "outline" },
    removed: { label: "Removed", variant: "destructive" },
};

/** Comparison panel for a note against its prior-period counterpart (`GET /v1/notes/{note_id}/diff`). */
export function XbrlNoteDiffView({
    against,
    counterpartOptions,
    data,
    error,
    isLoading,
    onAgainstChange,
    onClose,
}: {
    against: string | undefined;
    counterpartOptions: ReadonlyArray<{ label: string; value: string }>;
    data: null | V2NoteDiffResponse;
    error: unknown;
    isLoading: boolean;
    onAgainstChange: (against: string | undefined) => void;
    onClose: () => void;
}) {
    if (error) {
        return (
            <Section
                actions={(
                    <Button onClick={onClose} size="sm" type="button" variant="ghost">
                        <X />
                        Close
                    </Button>
                )}
                title="Note comparison"
            >
                <SecReadinessNotice error={error} operationId="getNoteDiff" title="Failed to compare note" />
            </Section>
        );
    }

    if (isLoading && !data) return <Skeleton className="h-40 w-full" />;

    if (!data) return null;

    const selectOptions = [
        { label: "Automatic prior counterpart", value: "__auto__" },
        ...counterpartOptions.filter(option => option.value !== data.note.note_id),
    ];

    return (
        <Section
            actions={(
                <div className="flex flex-wrap items-center gap-2">
                    {counterpartOptions.length > 0 && (
                        <FilterSelect
                            aria-label="Compare against note"
                            className="w-64"
                            onValueChange={value => onAgainstChange(value === "__auto__" ? undefined : value)}
                            options={selectOptions}
                            value={against ?? "__auto__"}
                        />
                    )}
                    <Button onClick={onClose} size="sm" type="button" variant="ghost">
                        <X />
                        Close
                    </Button>
                </div>
            )}
            description={`${data.note.form} (${formatDay(data.note.filing_date)})${data.against ? ` vs ${data.against.form} (${formatDay(data.against.filing_date)})` : ""}`}
            title={`Compare: ${data.note.title ?? data.note.concept}`}
        >
            {data.against === null
                ? (
                        <Notice badge="No counterpart" title="No prior-period counterpart found">
                            This note has no matching earlier-period counterpart to compare against. Select another note from the picker above if you want to compare manually.
                        </Notice>
                    )
                : (
                        <div className="flex flex-col gap-4">
                            <StatGrid>
                                <Stat label="Added" value={formatNumber(data.summary.added)} />
                                <Stat label="Removed" value={formatNumber(data.summary.removed)} />
                                <Stat label="Changed" value={formatNumber(data.summary.changed)} />
                                <Stat label="Unchanged" value={formatNumber(data.summary.unchanged)} />
                            </StatGrid>

                            {data.changes.length === 0
                                ? <Notice badge="Unchanged" title="No paragraph or table-row changes">Both filings carry identical text for this note.</Notice>
                                : (
                                        <div className="flex flex-col gap-3">
                                            {data.changes.map((change, index) => {
                                                const badge = CHANGE_BADGE[change.op];

                                                return (
                                                    <div className="border-border flex flex-col gap-2 rounded-md border p-3" key={index}>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Badge variant={badge.variant}>{badge.label}</Badge>
                                                            {change.numbers_only && <Badge variant="outline">Numbers only</Badge>}
                                                        </div>
                                                        {change.before !== null && (
                                                            <div className="bg-destructive/5 border-destructive/20 rounded border p-2.5">
                                                                <div className="text-muted-foreground mb-1 text-xs font-medium">Before</div>
                                                                <SafeMarkdown text={change.before} />
                                                            </div>
                                                        )}
                                                        {change.after !== null && (
                                                            <div className="bg-primary/5 border-primary/20 rounded border p-2.5">
                                                                <div className="text-muted-foreground mb-1 text-xs font-medium">After</div>
                                                                <SafeMarkdown text={change.after} />
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                        </div>
                    )}
        </Section>
    );
}
