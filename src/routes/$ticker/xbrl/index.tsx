import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import type { OperationId } from "@/lib/api/operations.gen";
import type {
    V2NoteLevel,
    V2XbrlConcept,
    V2XbrlConceptKind,
    V2XbrlDimensionsFilter,
    V2XbrlDuration,
    V2XbrlSelect,
} from "@/lib/api/types";

import { DebouncedInput } from "@/components/navigation/debounced-input";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { usePlanAllows } from "@/components/ui/credit-hint";
import { DateInput } from "@/components/ui/date-input";
import { DayRange } from "@/components/ui/day-range";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiRequestError } from "@/lib/api/errors";
import { listState } from "@/lib/api/list-state";
import {
    useInstrument,
    useV2Note,
    useV2NoteDiff,
    useV2NotesInfinite,
    useV2NoteTopicCatalogInfinite,
    useV2XbrlConceptsInfinite,
    useV2XbrlFactsInfinite,
} from "@/lib/api/queries";
import { useAutoLoadPages } from "@/lib/api/use-auto-load-pages";
import { formatDay } from "@/lib/format";
import { instrumentSubject } from "@/lib/instruments";
import { tickerHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import { IN_PLACE, optionalDay, optionalEnum, optionalText } from "@/lib/url-state";

import {
    DURATION_LABELS,
    NOTE_LEVEL_LABELS,
    XbrlConceptsView,
    XbrlFactsView,
    XbrlNoteDetailView,
    XbrlNoteDiffView,
    XbrlNotesView,
} from "./-components/xbrl-views";

const TABS = ["concepts", "facts", "notes"] as const;

type XbrlTab = (typeof TABS)[number];

const CUSTOM_VALUES = ["custom", "standard"] as const;

const KIND_VALUES = ["numeric", "text"] as const satisfies ReadonlyArray<V2XbrlConceptKind>;

const DIMENSIONS_VALUES = ["any", "none"] as const satisfies ReadonlyArray<V2XbrlDimensionsFilter>;

const DURATION_VALUES = ["instant", "quarter", "half_year", "nine_months", "year", "other"] as const satisfies ReadonlyArray<V2XbrlDuration>;

const SELECT_VALUES = ["latest", "first", "all"] as const satisfies ReadonlyArray<V2XbrlSelect>;

const NOTE_LEVEL_VALUES = ["note", "policy", "table", "detail", "cover", "statement"] as const satisfies ReadonlyArray<V2NoteLevel>;

const xbrlSearchSchema = z.object({
    against: optionalText(200),
    asOf: optionalDay(),
    axis: optionalText(300),
    concept: optionalText(500),
    diff: optionalText(200),
    dimensions: optionalEnum(DIMENSIONS_VALUES),
    duration: optionalEnum(DURATION_VALUES),
    filing: optionalText(30),
    form: optionalText(32),
    from: optionalDay(),
    isCustom: optionalEnum(CUSTOM_VALUES),
    kind: optionalEnum(KIND_VALUES),
    level: optionalEnum(NOTE_LEVEL_VALUES),
    member: optionalText(300),
    noteId: optionalText(200),
    q: optionalText(200),
    select: optionalEnum(SELECT_VALUES),
    tab: optionalEnum(TABS),
    to: optionalDay(),
    topic: optionalText(100),
});

type XbrlSearch = z.infer<typeof xbrlSearchSchema>;

export const Route = createFileRoute("/$ticker/xbrl/")({
    component: CompanyXbrlPage,
    head: ({ params }) => tickerHead(params.ticker, "XBRL"),
    validateSearch: xbrlSearchSchema,
});

const KIND_OPTIONS: Array<{ label: string; value: "all" | V2XbrlConceptKind }> = [
    { label: "All kinds", value: "all" },
    { label: "Numeric", value: "numeric" },
    { label: "Text", value: "text" },
];

const CUSTOM_OPTIONS: Array<{ label: string; value: "all" | "custom" | "standard" }> = [
    { label: "All concepts", value: "all" },
    { label: "Custom only", value: "custom" },
    { label: "Standard only", value: "standard" },
];

const DIMENSIONS_OPTIONS: Array<{ label: string; value: V2XbrlDimensionsFilter }> = [
    { label: "All rows", value: "any" },
    { label: "Consolidated only", value: "none" },
];

const DURATION_OPTIONS: Array<{ label: string; value: "all" | V2XbrlDuration }> = [
    { label: "All durations", value: "all" },
    ...DURATION_VALUES.map(value => ({ label: DURATION_LABELS[value], value })),
];

const SELECT_OPTIONS: Array<{ label: string; value: V2XbrlSelect }> = [
    { label: "Latest per period", value: "latest" },
    { label: "First filed per period", value: "first" },
    { label: "All filings", value: "all" },
];

const LEVEL_OPTIONS: Array<{ label: string; value: "all" | V2NoteLevel }> = [
    { label: "All levels", value: "all" },
    ...NOTE_LEVEL_VALUES.map(value => ({ label: NOTE_LEVEL_LABELS[value], value })),
];

function tierGateError(operationId: OperationId): ApiRequestError {
    return new ApiRequestError(403, {
        error: "plan_required",
        message: `Your current plan does not include ${operationId}.`,
    });
}

function CompanyXbrlPage() {
    const { ticker } = Route.useParams();

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const { data: instrument } = useInstrument(ticker);

    const company = instrument ? instrumentSubject(instrument) : ticker.toUpperCase();

    const tab: XbrlTab = search.tab ?? "concepts";

    const onChange = (patch: Partial<XbrlSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const onSelectConcept = (concept: V2XbrlConcept) => {
        if (concept.kind === "text") {
            onChange({ concept: concept.concept, diff: undefined, noteId: undefined, tab: "notes" });

            return;
        }

        onChange({ concept: concept.concept, tab: "facts" });
    };

    return (
        <div className="flex flex-col gap-4">
            <PageHeader
                description="Raw XBRL concepts, fact history over time with dimensions and point-in-time cutoffs, and filing notes by topic with period comparison."
                title="Raw XBRL facts & notes"
            />

            <Tabs
                className="gap-4"
                onValueChange={value => onChange({ tab: value === "concepts" ? undefined : value as XbrlTab })}
                value={tab}
            >
                <TabsList className={WRAPPING_TABS_LIST_CLASS} variant="line">
                    <TabsTrigger value="concepts">Concepts</TabsTrigger>
                    <TabsTrigger value="facts">Fact history</TabsTrigger>
                    <TabsTrigger value="notes">Notes & diff</TabsTrigger>
                </TabsList>

                <TabsContent value="concepts">
                    {tab === "concepts" && (
                        <ConceptsTab
                            company={company}
                            onChange={onChange}
                            onSelectConcept={onSelectConcept}
                            search={search}
                        />
                    )}
                </TabsContent>

                <TabsContent value="facts">
                    {tab === "facts" && (
                        <FactHistoryTab company={company} onChange={onChange} search={search} />
                    )}
                </TabsContent>

                <TabsContent value="notes">
                    {tab === "notes" && (
                        <NotesTab company={company} onChange={onChange} search={search} />
                    )}
                </TabsContent>
            </Tabs>
        </div>
    );
}

function ConceptsTab({
    company,
    onChange,
    onSelectConcept,
    search,
}: {
    company: string;
    onChange: (patch: Partial<XbrlSearch>) => void;
    onSelectConcept: (concept: V2XbrlConcept) => void;
    search: XbrlSearch;
}) {
    const allowed = usePlanAllows("listXbrlConcepts");

    const isCustom = search.isCustom === "custom" ? true : search.isCustom === "standard" ? false : undefined;

    const concepts = useV2XbrlConceptsInfinite(
        company,
        { axis: search.axis, isCustom, kind: search.kind, q: search.q },
        { enabled: allowed !== false },
    );

    if (allowed === false) {
        return <SecReadinessNotice error={tierGateError("listXbrlConcepts")} operationId="listXbrlConcepts" />;
    }

    const activeCount = [search.q, search.kind, search.isCustom, search.axis].filter(Boolean).length;

    return (
        <div className="flex flex-col gap-3">
            <FilterBar
                activeCount={activeCount}
                onReset={() => onChange({ axis: undefined, isCustom: undefined, kind: undefined, q: undefined })}
            >
                <FilterField className="sm:col-span-2" label="Search">
                    {id => (
                        <DebouncedInput
                            aria-label="Search concepts"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ q: value.trim() || undefined })}
                            placeholder="Concept name or label, e.g. bitcoin, debt, revenue"
                            value={search.q ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField label="Kind">
                    {id => (
                        <FilterSelect
                            aria-label="Concept kind"
                            className="w-full"
                            id={id}
                            onValueChange={value => onChange({ kind: value === "all" ? undefined : value })}
                            options={KIND_OPTIONS}
                            value={search.kind ?? "all"}
                        />
                    )}
                </FilterField>
                <FilterField label="Taxonomy">
                    {id => (
                        <FilterSelect
                            aria-label="Concept taxonomy"
                            className="w-full"
                            id={id}
                            onValueChange={value => onChange({ isCustom: value === "all" ? undefined : value })}
                            options={CUSTOM_OPTIONS}
                            value={search.isCustom ?? "all"}
                        />
                    )}
                </FilterField>
                <FilterField label="Axis">
                    {id => (
                        <DebouncedInput
                            aria-label="Filter concepts by axis"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ axis: value.trim() || undefined })}
                            placeholder="e.g. srt:ProductOrServiceAxis"
                            value={search.axis ?? ""}
                        />
                    )}
                </FilterField>
            </FilterBar>

            <XbrlConceptsView company={company} onSelectConcept={onSelectConcept} state={listState(concepts)} />
        </div>
    );
}

function FilingFilter({ label, onChange, value }: {
    label: string;
    onChange: (patch: Partial<XbrlSearch>) => void;
    value: string | undefined;
}) {
    return (
        <FilterField label="Filing accession">
            {id => (
                <DebouncedInput
                    aria-label={`Filter ${label} by filing accession`}
                    className="w-full"
                    id={id}
                    onCommit={input => onChange({ filing: input.trim() || undefined })}
                    placeholder="0000320193-26-000020"
                    value={value ?? ""}
                />
            )}
        </FilterField>
    );
}

function FactHistoryTab({
    company,
    onChange,
    search,
}: {
    company: string;
    onChange: (patch: Partial<XbrlSearch>) => void;
    search: XbrlSearch;
}) {
    const allowed = usePlanAllows("listXbrlFacts");

    const hasScope = Boolean(search.filing || search.concept?.split(",").some(value => value.trim()));

    const hasDimensionFilter = Boolean(search.axis || search.member);

    // Apply the API constraints to direct links as well as filters inherited from other tabs.
    const dimensions = hasDimensionFilter ? "any" : search.dimensions ?? "any";

    const select = search.filing ? "all" : search.select;

    const facts = useV2XbrlFactsInfinite(
        company,
        {
            asOf: search.asOf,
            axis: search.axis,
            concept: search.concept,
            dimensions,
            duration: search.duration,
            filing: search.filing,
            member: search.member,
            periodEndGte: search.from,
            periodEndLte: search.to,
            select,
        },
        { enabled: allowed !== false && hasScope },
    );

    if (allowed === false) {
        return <SecReadinessNotice error={tierGateError("listXbrlFacts")} operationId="listXbrlFacts" />;
    }

    const activeCount = [
        search.concept,
        search.axis,
        search.member,
        dimensions === "none",
        search.duration,
        !search.filing && select && select !== "latest",
        search.asOf,
        search.filing,
        search.from,
        search.to,
    ].filter(Boolean).length;

    return (
        <div className="flex flex-col gap-3">
            <FilterBar
                activeCount={activeCount}
                onReset={() => onChange({
                    asOf: undefined,
                    axis: undefined,
                    concept: undefined,
                    dimensions: undefined,
                    duration: undefined,
                    filing: undefined,
                    from: undefined,
                    member: undefined,
                    select: undefined,
                    to: undefined,
                })}
            >
                <FilterField className="sm:col-span-2" label="Concepts">
                    {id => (
                        <DebouncedInput
                            aria-label="Filter fact history by concept"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ concept: value.trim() || undefined })}
                            placeholder="Comma list, e.g. us-gaap:Revenues"
                            value={search.concept ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField label="Selection">
                    {id => (
                        <FilterSelect
                            aria-label="Selection mode"
                            className="w-full"
                            disabled={Boolean(search.filing)}
                            id={id}
                            onValueChange={value => onChange({ select: value === "latest" ? undefined : value as V2XbrlSelect })}
                            options={SELECT_OPTIONS}
                            value={select ?? "latest"}
                        />
                    )}
                </FilterField>
                <FilterField label="Dimensions">
                    {id => (
                        <FilterSelect
                            aria-label="Dimensions filter"
                            className="w-full"
                            disabled={hasDimensionFilter}
                            id={id}
                            onValueChange={value => onChange({ dimensions: value === "any" ? undefined : value })}
                            options={DIMENSIONS_OPTIONS}
                            value={dimensions}
                        />
                    )}
                </FilterField>
                <FilterField label="Duration">
                    {id => (
                        <FilterSelect
                            aria-label="Duration filter"
                            className="w-full"
                            id={id}
                            onValueChange={value => onChange({ duration: value === "all" ? undefined : value })}
                            options={DURATION_OPTIONS}
                            value={search.duration ?? "all"}
                        />
                    )}
                </FilterField>
                <FilterField label="Axis">
                    {id => (
                        <DebouncedInput
                            aria-label="Filter fact history by axis"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ axis: value.trim() || undefined })}
                            placeholder="e.g. srt:ProductOrServiceAxis"
                            value={search.axis ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField label="Member">
                    {id => (
                        <DebouncedInput
                            aria-label="Filter fact history by member"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ member: value.trim() || undefined })}
                            placeholder="e.g. us-gaap:ProductMember"
                            value={search.member ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField label="As-of date">
                    {id => (
                        <DateInput
                            aria-label="As-of date"
                            className="w-full"
                            id={id}
                            onValueCommit={value => onChange({ asOf: value || undefined })}
                            value={search.asOf ?? ""}
                        />
                    )}
                </FilterField>
                <FilingFilter label="fact history" onChange={onChange} value={search.filing} />
                <FilterField className="sm:col-span-2" label="Period end">
                    <DayRange
                        from={search.from}
                        labels={{ from: "Period end from", to: "Period end to" }}
                        onChange={patch => onChange(patch)}
                        to={search.to}
                    />
                </FilterField>
            </FilterBar>

            {hasScope
                ? <XbrlFactsView company={company} state={listState(facts)} />
                : <p className="text-muted-foreground text-sm">Enter a concept or filing accession to view fact history.</p>}
        </div>
    );
}

function NotesTab({
    company,
    onChange,
    search,
}: {
    company: string;
    onChange: (patch: Partial<XbrlSearch>) => void;
    search: XbrlSearch;
}) {
    const notesAllowed = usePlanAllows("listNotes");

    const noteAllowed = usePlanAllows("getNote");

    const diffAllowed = usePlanAllows("getNoteDiff");

    const catalogAllowed = usePlanAllows("listNoteTopicCatalog");

    const topicCatalog = useV2NoteTopicCatalogInfinite({ enabled: catalogAllowed !== false });

    useAutoLoadPages(topicCatalog, { enabled: catalogAllowed !== false });

    const topics = topicCatalog.data?.pages.flatMap(page => page.data) ?? [];

    const selectedTopic = search.topic ? topics.find(entry => entry.topic === search.topic) ?? null : null;

    const notes = useV2NotesInfinite(
        company,
        {
            asOf: search.asOf,
            concept: search.concept,
            filing: search.filing,
            form: search.form,
            level: search.level,
            periodEndGte: search.from,
            periodEndLte: search.to,
            q: search.q,
            topic: search.topic,
        },
        { enabled: notesAllowed !== false },
    );

    const noteDetail = useV2Note(search.noteId ?? null, { enabled: noteAllowed !== false && Boolean(search.noteId) });

    const noteDiff = useV2NoteDiff(search.diff ?? null, search.against, { enabled: diffAllowed !== false && Boolean(search.diff) });

    if (notesAllowed === false) {
        return <SecReadinessNotice error={tierGateError("listNotes")} operationId="listNotes" />;
    }

    const topicOptions = [
        { label: "All topics", value: "all" },
        ...topics.map(entry => ({ label: entry.label, value: entry.topic })),
    ];

    const loadedNotes = notes.data?.pages.flatMap(page => page.data) ?? [];

    const counterpartOptions = loadedNotes.map(item => ({
        label: `${item.form} · ${formatDay(item.filing_date)} · ${item.title ?? item.concept}`,
        value: item.note_id,
    }));

    const activeCount = [
        search.topic,
        search.level,
        search.concept,
        search.filing,
        search.form,
        search.q,
        search.asOf,
        search.from,
        search.to,
    ].filter(Boolean).length;

    return (
        <div className="flex flex-col gap-4">
            <FilterBar
                activeCount={activeCount}
                onReset={() => onChange({
                    asOf: undefined,
                    concept: undefined,
                    filing: undefined,
                    form: undefined,
                    from: undefined,
                    level: undefined,
                    q: undefined,
                    to: undefined,
                    topic: undefined,
                })}
            >
                <FilterField label="Topic">
                    {id => (
                        <FilterSelect
                            aria-label="Note topic"
                            className="w-full"
                            id={id}
                            onValueChange={value => onChange({ topic: value === "all" ? undefined : value })}
                            options={topicOptions}
                            value={search.topic ?? "all"}
                        />
                    )}
                </FilterField>
                <FilterField label="Level">
                    {id => (
                        <FilterSelect
                            aria-label="Note level"
                            className="w-full"
                            id={id}
                            onValueChange={value => onChange({ level: value === "all" ? undefined : value })}
                            options={LEVEL_OPTIONS}
                            value={search.level ?? "all"}
                        />
                    )}
                </FilterField>
                <FilterField label="Concept">
                    {id => (
                        <DebouncedInput
                            aria-label="Filter notes by concept"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ concept: value.trim() || undefined })}
                            placeholder="e.g. us-gaap:DebtDisclosureTextBlock"
                            value={search.concept ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField label="Search text">
                    {id => (
                        <DebouncedInput
                            aria-label="Search note text"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ q: value.trim() || undefined })}
                            placeholder="Title or text"
                            value={search.q ?? ""}
                        />
                    )}
                </FilterField>
                <FilingFilter label="notes" onChange={onChange} value={search.filing} />
                <FilterField label="Form">
                    {id => (
                        <DebouncedInput
                            aria-label="Filter notes by form"
                            className="w-full"
                            id={id}
                            onCommit={value => onChange({ form: value.trim() || undefined })}
                            placeholder="10-K, 10-Q"
                            value={search.form ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField label="As-of date">
                    {id => (
                        <DateInput
                            aria-label="Notes as-of date"
                            className="w-full"
                            id={id}
                            onValueCommit={value => onChange({ asOf: value || undefined })}
                            value={search.asOf ?? ""}
                        />
                    )}
                </FilterField>
                <FilterField className="sm:col-span-2" label="Period end">
                    <DayRange
                        from={search.from}
                        labels={{ from: "Note period end from", to: "Note period end to" }}
                        onChange={patch => onChange(patch)}
                        to={search.to}
                    />
                </FilterField>
            </FilterBar>

            {search.diff && (
                diffAllowed === false
                    ? <SecReadinessNotice error={tierGateError("getNoteDiff")} operationId="getNoteDiff" />
                    : (
                            <XbrlNoteDiffView
                                against={search.against}
                                counterpartOptions={counterpartOptions}
                                data={noteDiff.data}
                                error={noteDiff.error}
                                isLoading={noteDiff.isLoading}
                                onAgainstChange={against => onChange({ against })}
                                onClose={() => onChange({ against: undefined, diff: undefined })}
                            />
                        )
            )}

            {search.noteId && (
                noteAllowed === false
                    ? <SecReadinessNotice error={tierGateError("getNote")} operationId="getNote" />
                    : (
                            <XbrlNoteDetailView
                                data={noteDetail.data}
                                error={noteDetail.error}
                                isLoading={noteDetail.isLoading}
                                onClose={() => onChange({ noteId: undefined })}
                                onCompare={noteId => onChange({ against: undefined, diff: noteId })}
                            />
                        )
            )}

            <XbrlNotesView
                company={company}
                onCompareNote={note => onChange({ against: undefined, diff: note.note_id })}
                onOpenNote={note => onChange({ noteId: note.note_id })}
                selectedNoteId={search.noteId ?? null}
                selectedTopic={selectedTopic}
                state={listState(notes)}
            />
        </div>
    );
}
