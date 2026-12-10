import * as React from "react";

import type { PointInTime, PointInTimeSelection } from "@/lib/api/financial-history";
import type { FinancialFilingBasis, FinancialFilingPeriod, FinancialFilingsResponse, StatementType } from "@/lib/api/types";

import { Button } from "@/components/ui/button";
import { tierLabel, usePlanAllows } from "@/components/ui/credit-hint";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { FilterField } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { fromSerialized, isTierError } from "@/lib/api/errors";
import { filingAccession } from "@/lib/api/financial-history";
import { useFinancialStatementFilings } from "@/lib/api/queries";
import { pointInTimeLabel } from "@/lib/financials/history-display";
import { formatDay } from "@/lib/format";

const LATEST = "latest";

/** One choice of the "From filing" picker: an accession and its form + filing day. */
export type FilingChoice = { accession: string; label: string };

/** Preserve API order and deduplicate verified rendering identities; never fabricate a selected option. */
export function filingChoices(pages: ReadonlyArray<FinancialFilingsResponse>): Array<FilingChoice> {
    const seen = new Set<string>();

    return pages.flatMap(page => page.data).filter((filing) => {
        const identity = `${filing.company.cik}:${filing.accession}`;

        if (seen.has(identity)) return false;

        seen.add(identity);

        return true;
    }).map(filing => ({
        accession: filing.accession,
        label: `${filing.form ? `${filing.form} · ` : ""}${formatDay(filing.filing_date)} · ${filing.accession}`,
    }));
}

/** Both tabs share one inventory reader; selected filing and date/year/value choices never define membership. */
export function CompanyPointInTimeControls({ basis, company, period, statement, ...props }: Omit<React.ComponentProps<typeof PointInTimeControls>, "choices" | "directAccession" | "filingsLoading"> & {
    company: string;
    basis: FinancialFilingBasis;
    statement: StatementType;
    period: FinancialFilingPeriod;
}) {
    const allowed = usePlanAllows("listFinancialFilings");

    const query = useFinancialStatementFilings({ basis, company, enabled: allowed !== false, period, statement: [statement] });

    const pages = query.data?.pages;

    const choices = React.useMemo(() => filingChoices(pages ?? []), [pages]);

    const coverage = pages?.find(page => page.meta.coverage && page.meta.coverage.state !== "complete")?.meta.coverage;

    const error = query.error;

    const restart = Boolean(query.protocolError || fromSerialized(error)?.code === "cursor_mismatch");

    const loaded = choices.length > 0;

    const selectedMissing = props.filing && !choices.some(choice => choice.accession === props.filing);

    return (
        <>
            <PointInTimeControls {...props} choices={choices} filingsLoading={query.isLoading} key={`${company}:${basis}:${statement}:${period}`} />
            <div aria-live="polite" className="col-span-full space-y-2 text-xs text-muted-foreground">
                {(allowed === false || isTierError(error)) && <Notice badge={tierLabel("listFinancialFilings") ?? undefined} title="Your plan does not include Financials rendering inventory" />}
                {error && !isTierError(error) && <ErrorState error={error} title={loaded ? "Loaded rendering choices may be incomplete" : "Unable to load rendering choices"} />}
                {query.protocolError && <Notice title={query.protocolError} tone="warn" />}
                {coverage && <Notice title={`Rendering coverage is ${coverage.state}; choices may be incomplete`} tone="warn" />}
                {!query.complete && !error && !query.protocolError && allowed !== false && <span>{query.isFetching ? "Loading rendering choices…" : "Rendering inventory is incomplete."}</span>}
                {query.complete && !coverage && <span>{loaded ? `${choices.length} stored renderings loaded.` : "No stored renderings for this Financials scope."}</span>}
                {selectedMissing && (
                    <p>
                        Selected accession
                        {props.filing}
                        {" "}
                        {query.complete ? "is unavailable in this scope" : "has not been verified in this inventory"}
                        . Keep the selection or choose Latest filings explicitly.
                    </p>
                )}
                {(error || query.protocolError || coverage) && <Button disabled={query.isFetching} onClick={() => void (restart ? query.restart() : query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())} size="sm" variant="outline">{restart ? "Restart rendering list" : coverage && !error ? "Refresh rendering list" : "Retry rendering list"}</Button>}
            </div>
        </>
    );
}

/** Bounded local pages keep every loaded match reachable without mounting an unbounded menu. */
function RenderingPicker({ choices, disabled, filing, id, onChange }: {
    choices: ReadonlyArray<FilingChoice>;
    disabled: boolean;
    filing: string | undefined;
    id: string;
    onChange: (value: string) => void;
}) {
    const [open, setOpen] = React.useState(false);

    const [search, setSearch] = React.useState("");

    const [page, setPage] = React.useState(0);

    const matches = choices.filter(choice => choice.label.toLowerCase().includes(search.toLowerCase()));

    const lastPage = Math.max(0, Math.ceil(matches.length / 40) - 1);

    const currentPage = Math.min(page, lastPage);

    const shown = matches.slice(currentPage * 40, (currentPage + 1) * 40);

    const selected = choices.find(choice => choice.accession === filing);

    const choose = (value: string) => {
        onChange(value);

        setOpen(false);
    };

    const moveChoiceFocus = (event: React.KeyboardEvent<HTMLButtonElement>) => {
        const buttons = [...(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button") ?? [])];

        const index = buttons.findIndex(button => button === event.currentTarget);

        const moves: Record<string, number> = { ArrowDown: Math.min(index + 1, buttons.length - 1), ArrowUp: Math.max(index - 1, 0), End: buttons.length - 1, Home: 0 };

        if (Object.hasOwn(moves, event.key)) {
            event.preventDefault();

            buttons[moves[event.key]]?.focus();
        }
    };

    return (
        <Dialog onOpenChange={setOpen} open={open}>
            <DialogTrigger render={<Button aria-label="From filing" className="w-full min-w-0 justify-start truncate" disabled={disabled} id={id} variant="outline" />}>
                {filing ? selected?.label ?? `Selected: ${filing} (unverified)` : "Latest filings"}
            </DialogTrigger>
            <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
                <DialogTitle>From filing</DialogTitle>
                <DialogDescription>Choose one stored rendering, including its comparison periods and derived values. As-of separately selects the latest rendering per period known by a day.</DialogDescription>
                <Input
                    aria-label="Search rendering choices"
                    onChange={(event) => {
                        setSearch(event.target.value);

                        setPage(0);
                    }}
                    placeholder="Search form, date or accession"
                    value={search}
                />
                <div aria-label="Rendering choices" className="max-h-72 space-y-1 overflow-y-auto" role="group">
                    <Button aria-pressed={!filing} className="w-full justify-start" onClick={() => choose(LATEST)} onKeyDown={moveChoiceFocus} variant="ghost">Latest filings</Button>
                    {shown.map(choice => <Button aria-pressed={filing === choice.accession} className="w-full justify-start whitespace-normal text-left" key={choice.accession} onClick={() => choose(choice.accession)} onKeyDown={moveChoiceFocus} variant="ghost">{choice.label}</Button>)}
                    {!matches.length && <p>No loaded rendering matches.</p>}
                </div>
                <div className="flex items-center justify-between gap-2">
                    <Button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} size="sm" variant="outline">Previous choices</Button>
                    <span role="status">
                        {matches.length}
                        {" "}
                        matches · page
                        {" "}
                        {currentPage + 1}
                        {" "}
                        of
                        {" "}
                        {lastPage + 1}
                    </span>
                    <Button disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)} size="sm" variant="outline">Next choices</Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** One SEC accession typed in (dashed or 18 digits), applied on submit; an invalid one is named, never sent. */
export function AccessionEntry({ filing, id, onChange }: { filing?: string; id: string; onChange: (accession: string) => void }) {
    const [draft, setDraft] = React.useState(filing ?? "");

    const [invalid, setInvalid] = React.useState(false);

    return (
        <form
            className="flex flex-col gap-1"
            onSubmit={(event) => {
                event.preventDefault();

                const parsed = filingAccession.safeParse(draft);

                setInvalid(!parsed.success);

                if (parsed.success) onChange(parsed.data);
            }}
        >
            <div className="flex gap-2">
                <Input
                    aria-describedby={invalid ? `${id}-error` : undefined}
                    aria-invalid={invalid}
                    id={id}
                    maxLength={24}
                    onChange={(event) => {
                        setDraft(event.target.value);

                        setInvalid(false);
                    }}
                    placeholder="SEC accession"
                    value={draft}
                />
                <Button type="submit" variant="outline">Apply filing</Button>
            </div>
            {invalid && <p className="text-xs text-destructive" id={`${id}-error`} role="alert">Enter a valid SEC accession.</p>}
        </form>
    );
}

/**
 * The point-in-time controls for Financials: "As of" = the
 * newest rendering of each period filed on or before that day; "From filing" = the rendering of one filing. Picking one
 * clears the other. Two labelled `FilterField`s of the tab's `FilterBar` (the "when" row).
 */
export function PointInTimeControls({ asOf, choices = [], directAccession = false, filing, filingsLoading = false, onChange }: {
    asOf: string | undefined;
    choices?: ReadonlyArray<FilingChoice>;
    directAccession?: boolean;
    filingsLoading?: boolean;
    filing: string | undefined;
    onChange: (patch: PointInTimeSelection) => void;
}) {
    return (
        <>
            <FilterField label="As of">
                {id => (
                    <DateInput
                        aria-label="As of"
                        className="w-full"
                        id={id}
                        onValueCommit={value => onChange({ asOf: value || undefined, filing: undefined })}
                        title="As filed on or before this New York day"
                        value={asOf ?? ""}
                    />
                )}
            </FilterField>
            <FilterField label="From filing">
                {id => directAccession
                    ? <AccessionEntry filing={filing} id={id} key={`${asOf ?? ""}:${filing ?? ""}`} onChange={value => onChange({ asOf: undefined, filing: value })} />
                    : (
                            <RenderingPicker
                                choices={choices}
                                disabled={filingsLoading === true && !filing && choices.length === 0}
                                filing={filing}
                                id={id}
                                onChange={value => onChange({ asOf: undefined, filing: value === LATEST ? undefined : value })}
                            />
                        )}
            </FilterField>
        </>
    );
}

/** The banner of a point-in-time answer (`meta.point_in_time`), with the way back to the current renderings. */
export function PointInTimeBanner({ onClear, pointInTime, selection }: {
    onClear: () => void;
    pointInTime: null | PointInTime | undefined;
    selection?: PointInTimeSelection;
}) {
    const conflict = selection?.asOf && selection.filing;

    const label = conflict
        ? "Choose an as-of date or a filing accession"
        : pointInTimeLabel(pointInTime ?? { as_of: selection?.asOf ?? null, filing: selection?.filing ?? null });

    if (!label) return null;

    return (
        <div data-testid="point-in-time-banner">
            <Notice badge="Point in time" title={`Point in time: ${label[0].toLowerCase()}${label.slice(1)}`}>
                <div className="flex flex-wrap items-center gap-3">
                    {pointInTime && <span>Values known at this cutoff, calculated using current rules and the current split basis.</span>}
                    <Button onClick={onClear} size="sm" variant="outline">Back to current</Button>
                </div>
            </Notice>
        </div>
    );
}
