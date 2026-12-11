import { createFileRoute, Link } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { V2HolderSource } from "@/lib/api/types";

import { AlertEntryPoints, ENTRY_TYPES } from "@/components/alerts/create-alert-button";
import { DebouncedInput } from "@/components/navigation/debounced-input";
import { HolderChangesList, HoldersList, HoldersOverview } from "@/components/sec/holder-views";
import { ChangeTypeChips } from "@/components/sec/ownership-views";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listState } from "@/lib/api/list-state";
import { useHolderChangesInfinite, useHoldersInfinite } from "@/lib/api/queries";
import { formatDay } from "@/lib/format";
import { tickerHead, WRAPPING_TABS_LIST_CLASS } from "@/lib/layout";
import { HOLDER_SOURCE_LABELS } from "@/lib/sec/fund";
import { changeTypesParam, INSTRUMENT_OPTIONS, parseChangeTypes, parseCikList } from "@/lib/sec/ownership";
import { latest13fPeriodEnd, QUARTER_PICKER_COUNT, quarterModePatch, quarterPickerOptions, quarterRangeIgnored, quarterRangeOf, recentQuarterEnds } from "@/lib/sec/source";
import { IN_PLACE, optionalDay, optionalEnum, optionalText } from "@/lib/url-state";

const TABS = ["overview", "13f", "nport", "issuer_file", "13dg", "changes"] as const;

/**
 * `?tab=` (default overview), `?period=<quarter end>` (default: the latest due quarter, nothing sent), `?instruments=all`
 * (13F incl. options and principal amounts; default common shares), and the changes tab's `?types=new,added`,
 * `?filer=<CIK list>`, `?prior=<quarter end>`. A 13F quarter range (Data API 15.4, additive; old URLs keep their one
 * quarter): `?from=<quarter end>` (`&to=<quarter end>`, default the latest due quarter) on the 13F and changes tabs.
 */
const holdersSearchSchema = z.object({
    comparison: optionalEnum(["previous_available"]),
    filer: optionalText(600),
    from: optionalDay(),
    instruments: optionalEnum(["all"]),
    period: optionalDay(),
    prior: optionalDay(),
    tab: optionalEnum(TABS),
    to: optionalDay(),
    types: optionalText(60),
});

type HoldersSearch = z.infer<typeof holdersSearchSchema>;

export const Route = createFileRoute("/$ticker/holders/")({
    component: HoldersPage,
    head: ({ params }) => tickerHead(params.ticker, "Holders"),
    validateSearch: holdersSearchSchema,
});

/** Holder rows per page (the API allows up to 1 000). */
const HOLDERS_PAGE = 100;

/** Quarter ends the period picker offers (newest due quarter first). */
const PICKER_QUARTERS = QUARTER_PICKER_COUNT;

/** The picker's "server default" entry: no `period_end` sent (13F: the newest quarter whose deadline passed; N-PORT: today). */
const LATEST = "latest";

type Tab = (typeof TABS)[number];

const SOURCES: ReadonlyArray<V2HolderSource> = ["13f", "nport", "issuer_file", "13dg"];

/** The default prior quarter: the API's previous quarter (nothing sent). */
const PREVIOUS = "previous";

/** The quarter mode of the 13F and changes tabs: one quarter (`?period=`) or a range (`?from=&to=`). */
const MODE_OPTIONS = [{ label: "One quarter", value: "quarter" }, { label: "Quarter range", value: "range" }];

/** A new range starts one year back (four quarters), within the loaded 13F history. */
const DEFAULT_RANGE_QUARTERS = 4;

/**
 * Who holds this stock or fund (Data API 7.0, `/v1/holders?symbol=`, owner decision 12): an overview of the sources
 * (13F managers, N-PORT funds, ETF issuer files and, since 19.0, the 13D / 13G holders of 5 % or more — each with its
 * own as-of, never merged), each source's full list, and the 13F position changes. A source's list is only asked once
 * its tab is open.
 */
function HoldersPage() {
    const { ticker } = Route.useParams();

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const tab: Tab = search.tab ?? "overview";

    const onChange = (patch: Partial<HoldersSearch>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const setTab = (value: Tab) => onChange({ tab: value === "overview" ? undefined : value });

    // The picker's quarters, from the newest one whose 13F reports are due (taken once per mount).
    const [quarters] = React.useState(() => recentQuarterEnds(latest13fPeriodEnd(new Date()), PICKER_QUARTERS));

    const periodEnd = search.period;

    const period = periodEnd ?? LATEST;

    const setPeriod = (value: string) => onChange({ period: value === LATEST ? undefined : value });

    // `instruments` is a 13F filter: sent with the overview and the 13F list only.
    const instruments = search.instruments;

    const instrumentsApply = tab === "overview" || tab === "13f";

    // Issuer files and the 13D / 13G filings are read as they stand today: no quarter applies on their tabs.
    const quarterTab = tab !== "issuer_file" && tab !== "13dg";

    const changeTypes = parseChangeTypes(search.types) ?? [];

    const filers = parseCikList(search.filer);

    // A quarter range applies to the 13F list and the changes only (the overview, N-PORT and issuer files have none).
    const rangeTab = tab === "13f" || tab === "changes";

    const range = quarterRangeOf(search.from, search.to, quarters[0]);

    const ranged = rangeTab && range !== null;

    const requestRange = ranged ? { from: range.from, to: range.to } : undefined;

    // A change history reads ONE manager (the API refuses several with a range): the first CIK of the list.
    const rangeFiler = ranged && filers && filers.length > 1 ? filers.slice(0, 1) : filers;

    // A range clears `?period=` / `?prior=` (one scope in the URL and the query key); one quarter clears the range.
    const setMode = (value: string) => onChange(quarterModePatch(value, quarters[0], DEFAULT_RANGE_QUARTERS));

    // What the URL asked for and the page could not read as asked: said, never a silent fallback.
    const rangeNotice = rangeTab ? (range?.notice ?? quarterRangeIgnored(search.from)) : null;

    const rangeOptions = (current: string | undefined) => quarterPickerOptions(quarters[0], PICKER_QUARTERS, current ?? null);

    // The prior quarter is one of the quarters before the picked (or latest due) one.
    const priorOptions = React.useMemo(() => {
        const current = periodEnd ?? quarters[0];

        const before = ranged ? [] : recentQuarterEnds(current, PICKER_QUARTERS + 1).slice(1);

        return [
            { label: "The previous quarter", value: PREVIOUS },
            ...(ranged || (filers?.length ?? 0) <= 1 || search.comparison ? [{ label: "Previous available report", value: "previous_available" }] : []),
            ...[...before, ...(!ranged && search.prior && !before.includes(search.prior) ? [search.prior] : [])]
                .map(quarter => ({ label: `Compared with ${formatDay(quarter)}`, value: quarter })),
        ];
    }, [filers?.length, periodEnd, quarters, ranged, search.comparison, search.prior]);

    // A linked quarter older than the picker's is offered too (the URL is the state; as on `/sec/$cik`).
    const periodOptions = React.useMemo(
        () => [{ label: "Latest due quarter", value: LATEST }, ...quarterPickerOptions(quarters[0], PICKER_QUARTERS, periodEnd ?? null)],
        [periodEnd, quarters],
    );

    const overview = useHoldersInfinite({ instruments, limit: 25, periodEnd, symbol: tab === "overview" ? ticker : "" });

    const thirteenF = useHoldersInfinite({ instruments, limit: HOLDERS_PAGE, periodEnd, range: tab === "13f" ? requestRange : undefined, source: "13f", symbol: tab === "13f" ? ticker : "" });

    const nport = useHoldersInfinite({ limit: HOLDERS_PAGE, periodEnd, source: "nport", symbol: tab === "nport" ? ticker : "" });

    // Issuer files are read as of their newest file: the quarter picker does not apply.
    const issuerFile = useHoldersInfinite({ limit: HOLDERS_PAGE, source: "issuer_file", symbol: tab === "issuer_file" ? ticker : "" });

    // The current 13D / 13G filings: no quarter either.
    const beneficial = useHoldersInfinite({ limit: HOLDERS_PAGE, source: "13dg", symbol: tab === "13dg" ? ticker : "" });

    const changes = useHolderChangesInfinite({
        comparison: !ranged && search.prior ? undefined : search.comparison,
        filer: rangeFiler,
        limit: HOLDERS_PAGE,
        periodEnd,
        priorPeriodEnd: search.prior,
        range: tab === "changes" ? requestRange : undefined,
        symbol: tab === "changes" ? ticker : "",
        type: changeTypes.length > 0 ? changeTypes : undefined,
    });

    const bySource = { "13dg": beneficial, "13f": thirteenF, "issuer_file": issuerFile, "nport": nport };

    // What the open tab's bar shows (a day pair / chip group counts once) and what "Reset filters" clears.
    const activeCount = tab === "changes"
        ? [ranged || periodEnd, changeTypes.length > 0, search.comparison || (!ranged && search.prior), search.filer].filter(Boolean).length
        : [quarterTab && (ranged || periodEnd), instrumentsApply && instruments].filter(Boolean).length;

    const onReset = () => onChange(tab === "changes"
        ? { comparison: undefined, filer: undefined, from: undefined, period: undefined, prior: undefined, to: undefined, types: undefined }
        : { period: undefined, ...(rangeTab && { from: undefined, to: undefined }), ...(instrumentsApply && { instruments: undefined }) });

    // A holder row of a 13F range opens that manager's change history in this security (one call, the same quarters).
    const historyOf = ranged && tab === "13f"
        ? (cik: string) => (
                <Link
                    className="text-primary underline-offset-4 hover:underline"
                    from={Route.fullPath}
                    search={prev => ({ ...prev, filer: cik, from: search.from, tab: "changes" as const, to: search.to })}
                    title="This manager's changes in this security over the same quarters"
                >
                    History
                </Link>
            )
        : undefined;

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                actions={<AlertEntryPoints symbol={ticker} types={ENTRY_TYPES.holders} />}
                description={(
                    <>
                        Who holds this security, per source: managers&apos; quarterly 13F reports, funds&apos; N-PORT
                        reports, ETFs&apos; own daily holdings files and the current Schedule 13D / 13G filings of holders
                        of 5 % or more. The sources overlap and have different dates, so each is listed on its own.
                    </>
                )}
                title="Holders"
            />

            <Tabs className="gap-4" onValueChange={value => setTab(value as Tab)} value={tab}>
                {/* Wraps at phone width: the page never scrolls sideways. */}
                <TabsList className={WRAPPING_TABS_LIST_CLASS} variant="line">
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    {SOURCES.map(source => (
                        <TabsTrigger key={source} value={source}>{HOLDER_SOURCE_LABELS[source]}</TabsTrigger>
                    ))}
                    <TabsTrigger value="changes">13F changes</TabsTrigger>
                </TabsList>

                {/* Issuer files and 13D / 13G filings are read as they stand today: no quarter on those tabs ([FU2870]), so no bar. */}
                {quarterTab && (
                    <FilterBar activeCount={activeCount} onReset={onReset}>
                        {rangeTab && (
                            <FilterField label="Quarters">
                                {id => <FilterSelect aria-label="Quarter mode" className="w-full" id={id} onValueChange={setMode} options={MODE_OPTIONS} value={ranged ? "range" : "quarter"} />}
                            </FilterField>
                        )}
                        {ranged
                            ? (
                                    <>
                                        <FilterField label="From quarter">
                                            {id => (
                                                <FilterSelect
                                                    aria-label="From quarter"
                                                    className="w-full"
                                                    id={id}
                                                    onValueChange={value => onChange({ from: value })}
                                                    options={rangeOptions(range.from)}
                                                    value={range.from}
                                                />
                                            )}
                                        </FilterField>
                                        <FilterField label="To quarter">
                                            {id => (
                                                <FilterSelect
                                                    aria-label="To quarter"
                                                    className="w-full"
                                                    id={id}
                                                    onValueChange={value => onChange({ to: value === LATEST ? undefined : value })}
                                                    options={[{ label: "Latest due quarter", value: LATEST }, ...rangeOptions(range.to)]}
                                                    value={range.to ?? LATEST}
                                                />
                                            )}
                                        </FilterField>
                                    </>
                                )
                            : (
                                    <FilterField label="Quarter">
                                        {id => <FilterSelect aria-label="Quarter" className="w-full" id={id} onValueChange={setPeriod} options={periodOptions} value={period} />}
                                    </FilterField>
                                )}
                        {instrumentsApply && (
                            <FilterField label="13F instruments">
                                {id => (
                                    <FilterSelect
                                        aria-label="13F instruments"
                                        className="w-full"
                                        id={id}
                                        onValueChange={value => onChange({ instruments: value === "all" ? "all" : undefined })}
                                        options={INSTRUMENT_OPTIONS}
                                        value={instruments ?? "shares"}
                                    />
                                )}
                            </FilterField>
                        )}
                        {tab === "changes" && (
                            <FilterField label="Compared with">
                                {id => (
                                    <FilterSelect
                                        aria-label="Comparison baseline"
                                        className="w-full"
                                        id={id}
                                        onValueChange={value => onChange({
                                            comparison: value === "previous_available" ? value : undefined,
                                            prior: value === PREVIOUS || value === "previous_available" ? undefined : value,
                                        })}
                                        options={priorOptions}
                                        value={(!ranged ? search.prior : undefined) ?? search.comparison ?? PREVIOUS}
                                    />
                                )}
                            </FilterField>
                        )}
                        {tab === "changes" && (
                            <FilterField label="Manager CIKs">
                                {id => (
                                    <DebouncedInput
                                        aria-label="Manager CIKs"
                                        className="w-full"
                                        id={id}
                                        onCommit={value => onChange({ filer: value.trim() || undefined })}
                                        placeholder={search.comparison ? "One manager CIK" : "Comma list"}
                                        value={search.filer ?? ""}
                                    />
                                )}
                            </FilterField>
                        )}
                        {tab === "changes" && (
                            <FilterField className="sm:col-span-2" label="Change types">
                                <div data-testid="changes-filters">
                                    <ChangeTypeChips onChange={types => onChange({ types: changeTypesParam(types) })} value={changeTypes} />
                                </div>
                            </FilterField>
                        )}
                    </FilterBar>
                )}

                {rangeNotice && <div className="text-muted-foreground text-xs" data-testid="range-notice" role="status">{rangeNotice}</div>}

                <TabsContent value="overview">
                    <HoldersOverview onShowAll={setTab} state={listState(overview)} />
                </TabsContent>

                {SOURCES.map(source => (
                    <TabsContent key={source} value={source}>
                        <HoldersList
                            exportScope={ticker}
                            historyLink={source === "13f" ? historyOf : undefined}
                            range={source === "13f" && ranged}
                            source={source}
                            state={listState(bySource[source])}
                        />
                    </TabsContent>
                ))}

                <TabsContent className="flex flex-col gap-3" value="changes">
                    {search.filer && !filers && <div className="text-muted-foreground text-xs">No CIK in this list: every manager is shown</div>}
                    {ranged && filers && filers.length > 1 && (
                        <div className="text-muted-foreground text-xs" data-testid="range-one-filer">
                            {`A quarter range follows one manager at a time: showing ${filers[0]}`}
                        </div>
                    )}
                    {ranged && (
                        <div className="text-muted-foreground text-xs" data-testid="range-scope">
                            {`${range.quarters} current quarter${range.quarters === 1 ? "" : "s"}, newest first. Each row shows the reporting dates compared. Each page is one call.`}
                        </div>
                    )}
                    <HolderChangesList exportScope={ticker} state={listState(changes)} />
                </TabsContent>
            </Tabs>
        </div>
    );
}
