import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";

import type { SecPanelTarget } from "@/components/sec/sec-source-panel";

import { SecIpoStatements } from "@/components/ipo/sec-ipo-statements";
import { InsiderProfileBanner } from "@/components/people/insider-profile-banner";
import { HolderChangesList } from "@/components/sec/holder-views";
import { ChangeTypeChips } from "@/components/sec/ownership-views";
import {
    SecFilerHeader,
    SecFilingsView,
    SecFundView,
    SecLifecycleView,
    SecPortfolioView,
    SecPrivateOfferingsView,
} from "@/components/sec/sec-filer-views";
import { SecSourceDialog } from "@/components/sec/sec-source-panel";
import { Button } from "@/components/ui/button";
import { FilterBar, FilterField } from "@/components/ui/filter-bar";
import { FilterSelect } from "@/components/ui/filter-select";
import { NotFound } from "@/components/ui/not-found";
import { PageContainer } from "@/components/ui/page-container";
import { Section } from "@/components/ui/section";
import { isNotFound } from "@/lib/api/errors";
import { listState } from "@/lib/api/list-state";
import { useFilerHoldingChangesInfinite, useFilerHoldingsInfinite, useV2Filer, useV2FilingsInfinite, useV2OfferingsInfinite } from "@/lib/api/queries";
import { V2_FILER_EXPANDS } from "@/lib/api/v2";
import { formatDay } from "@/lib/format";
import { titleHead } from "@/lib/layout";
import { FILER_ANCHORS, FILER_FILINGS_PAGE, isManagerFiler } from "@/lib/navigation";
import { recentFiler, useRecordRecent } from "@/lib/recents";
import { changeTypesParam, INSTRUMENT_OPTIONS, parseChangeTypes } from "@/lib/sec/ownership";
import { latest13fPeriodEnd, QUARTER_PICKER_COUNT, quarterModePatch, quarterPickerOptions, quarterRangeIgnored, quarterRangeOf } from "@/lib/sec/source";
import { IN_PLACE, optionalAccession, optionalDay, optionalEnum, optionalFlag, optionalText } from "@/lib/url-state";

/**
 * `?form=` (the filings' form filter), `?period=<quarter end>` (the 13F portfolio, asked once set), `?instruments=all`
 * (the portfolio incl. options and principal amounts), `?changes=true` (the position changes, asked once set) with
 * `?ctypes=new,added`, `?docs=<accession>`. A 13F quarter range (Data API 15.4, additive; old URLs keep their one
 * quarter): `?from=<quarter end>` (`&to=<quarter end>`, default the latest due quarter) = the portfolio over time and
 * the changes of every quarter pair, newest first.
 */
const filerSearchSchema = z.object({
    changes: optionalFlag(),
    comparison: optionalEnum(["previous_available"]),
    ctypes: optionalText(60),
    docs: optionalAccession(),
    form: optionalText(20),
    from: optionalDay(),
    instruments: optionalEnum(["all"]),
    ipo: optionalText(160),
    period: optionalDay(),
    to: optionalDay(),
});

/** The quarter mode of the portfolio: one quarter (`?period=`) or a range (`?from=&to=`). */
const MODE_OPTIONS = [{ label: "One quarter", value: "quarter" }, { label: "Quarter range", value: "range" }];

/** A new range starts one year back (four quarters), within the loaded 13F history. */
const DEFAULT_RANGE_QUARTERS = 4;

/** The "To quarter" picker's server-default entry (nothing sent). */
const LATEST = "latest";

/**
 * One SEC filer by CIK — outside `$ticker` on purpose: a pre-IPO issuer, a SPAC or a 13F manager without an exchange
 * listing has no ticker, and none is invented (no asset row, no fake `$ticker`). Reached from the search, `/institutions`,
 * the holders / holdings / portfolio cells and the company overview's CIK; the sidebar's context lists its blocks
 * (`FILER_ANCHORS`). Identity + lifecycle = one `GET /v1/filers/{cik}` with every
 * expansion (`fund` = a fund registrant's series, its own block when the filer has any; `private_offerings` = the
 * summary of its Form D private offerings, whose rows then come from `GET /v1/offerings?company=<cik>`); the filings = `GET /v1/filings?symbol=<cik>` (a CIK with a listed stock or a fund that is its own registrant; an unlisted filer answers 404, as 6.x's `company=<cik>`); a 13F manager's portfolio = `GET /v1/filers/{cik}/holdings`
 * for one quarter, asked on a click.
 */
export const Route = createFileRoute("/sec/$cik")({
    component: SecFilerPage,
    head: ({ params }) => titleHead(`SEC filer ${params.cik}`),
    validateSearch: filerSearchSchema,
});

const PORTFOLIO_PAGE = 25;

const OFFERINGS_PAGE = 25;

const CHANGES_PAGE = 50;

function SecFilerPage() {
    const { cik: rawCik } = Route.useParams();

    const cik = /^\d{1,10}$/.test(rawCik) ? String(Number(rawCik)) : "";

    const search = Route.useSearch();

    const navigate = Route.useNavigate();

    const onChange = (patch: z.infer<typeof filerSearchSchema>) => void navigate({ ...IN_PLACE, search: prev => ({ ...prev, ...patch }) });

    const form = search.form ?? null;

    const target: null | SecPanelTarget = search.docs ? { accession: search.docs, kind: "filing", title: `CIK ${cik} · ${search.docs}` } : null;

    // The 13F portfolio costs a request: asked on a click, for the newest quarter whose reports are due.
    const period = search.period ?? null;

    // The newest quarter whose 13F reports are due, taken once per mount (the picker's first entry).
    const [latestQuarter] = React.useState(() => latest13fPeriodEnd(new Date()));

    // A quarter range (`?from=&to=`): the portfolio and the changes of every quarter of it, newest first.
    const range = quarterRangeOf(search.from, search.to, latestQuarter);

    const requestRange = range ? { from: range.from, to: range.to } : undefined;

    const filer = useV2Filer(cik, V2_FILER_EXPANDS);

    const filings = useV2FilingsInfinite({ form: form ? [form] : undefined, limit: FILER_FILINGS_PAGE, symbol: cik });

    // Idle (no CIK) until a quarter or a range is picked.
    const portfolio = useFilerHoldingsInfinite({
        cik: period || range ? cik : "",
        instruments: search.instruments,
        limit: PORTFOLIO_PAGE,
        periodEnd: period ?? undefined,
        range: requestRange,
    });

    const changeTypes = parseChangeTypes(search.ctypes) ?? [];

    // The position changes cost a request: asked on a click, for the portfolio's quarter (else the newest due one).
    const changes = useFilerHoldingChangesInfinite({
        cik: search.changes ? cik : "",
        comparison: search.comparison,
        limit: CHANGES_PAGE,
        periodEnd: period ?? undefined,
        range: requestRange,
        type: changeTypes.length > 0 ? changeTypes : undefined,
    });

    const privateOfferings = filer.data?.private_offerings ?? null;

    // The offerings list costs a request: only for a filer whose summary names at least one offering.
    const offerings = useV2OfferingsInfinite({
        company: cik,
        enabled: cik.length > 0 && (privateOfferings?.count ?? 0) > 0,
        limit: OFFERINGS_PAGE,
    });

    useRecordRecent(filer.data ? recentFiler(filer.data) : null);

    if (!cik) return <NotFound />;

    const facet = filings.data?.pages[0]?.meta.form_facet ?? [];

    const isManager = isManagerFiler(filer.data, facet.map(entry => entry.form));

    // A CIK the registry does not know (404 not_covered) is that one notice, not repeated by the lifecycle and filings
    // blocks (UI walk F089).
    if (isNotFound(filer.error)) {
        return (
            <PageContainer>
                <SecFilerHeader cik={cik} data={null} error={filer.error} isLoading={false} />
            </PageContainer>
        );
    }

    // A range clears `?period=` (one scope in the URL and the query key); one quarter clears the range.
    const setMode = (value: string) => {
        const { from, period: nextPeriod, to } = quarterModePatch(value, latestQuarter, DEFAULT_RANGE_QUARTERS, period ?? latestQuarter);

        onChange({ from, period: nextPeriod, to });
    };

    // What the URL asked for and the page could not read as asked: said, never a silent fallback.
    const rangeNotice = range?.notice ?? quarterRangeIgnored(search.from);

    const portfolioFilters = period || range
        ? (
                <FilterBar activeCount={(search.instruments ? 1 : 0) + (range ? 1 : 0)} onReset={() => onChange({ from: undefined, instruments: undefined, to: undefined })}>
                    <FilterField label="Quarters">
                        {id => <FilterSelect aria-label="Quarter mode" className="w-full" id={id} onValueChange={setMode} options={MODE_OPTIONS} value={range ? "range" : "quarter"} />}
                    </FilterField>
                    {range
                        ? (
                                <>
                                    <FilterField label="From quarter">
                                        {id => (
                                            <FilterSelect
                                                aria-label="From quarter"
                                                className="w-full"
                                                id={id}
                                                onValueChange={value => onChange({ from: value })}
                                                options={quarterPickerOptions(latestQuarter, QUARTER_PICKER_COUNT, range.from)}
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
                                                options={[{ label: "Latest due quarter", value: LATEST }, ...quarterPickerOptions(latestQuarter, QUARTER_PICKER_COUNT, range.to ?? null)]}
                                                value={range.to ?? LATEST}
                                            />
                                        )}
                                    </FilterField>
                                </>
                            )
                        : (
                                <FilterField label="Quarter">
                                    {id => (
                                        <FilterSelect
                                            aria-label="13F quarter"
                                            className="w-full"
                                            id={id}
                                            onValueChange={value => onChange({ period: value })}
                                            options={quarterPickerOptions(latestQuarter, QUARTER_PICKER_COUNT, period)}
                                            value={period ?? latestQuarter}
                                        />
                                    )}
                                </FilterField>
                            )}
                    <FilterField label="Instruments">
                        {id => (
                            <FilterSelect
                                aria-label="13F instruments"
                                className="w-full"
                                id={id}
                                onValueChange={value => onChange({ instruments: value === "all" ? "all" : undefined })}
                                options={INSTRUMENT_OPTIONS}
                                value={search.instruments ?? "shares"}
                            />
                        )}
                    </FilterField>
                </FilterBar>
            )
        : null;

    return (
        <PageContainer>
            <div className="scroll-mt-20" id={FILER_ANCHORS.profile}>
                <SecFilerHeader cik={cik} data={filer.data} error={filer.error} isLoading={filer.isLoading} />
            </div>

            {filer.data && <SecIpoStatements cik={cik} key={cik} onSelect={ipo => onChange({ ipo })} selectedId={search.ipo} />}

            <InsiderProfileBanner cik={cik} enabled={filer.data !== null && !isManager} />

            <Section title="Lifecycle">
                <SecLifecycleView data={filer.data} error={filer.error} isLoading={filer.isLoading} />
            </Section>

            {filer.data?.fund && (
                <Section className="scroll-mt-20" id={FILER_ANCHORS.fund} title="Fund series">
                    <SecFundView data={filer.data} />
                </Section>
            )}

            {privateOfferings && (
                <Section className="scroll-mt-20" id={FILER_ANCHORS.offerings} title="Private offerings (Form D)">
                    <SecPrivateOfferingsView
                        error={offerings.error}
                        exportScope={`cik-${cik}`}
                        hasNextPage={Boolean(offerings.hasNextPage)}
                        isFetchingNextPage={offerings.isFetchingNextPage}
                        isLoading={offerings.isLoading}
                        onMore={() => void offerings.fetchNextPage()}
                        pages={offerings.data?.pages ?? []}
                        summary={privateOfferings}
                    />
                </Section>
            )}

            {isManager && (
                <>
                    <Section
                        actions={!period && !range && (
                            <div className="flex flex-wrap gap-2">
                                <Button onClick={() => onChange({ period: latestQuarter })} size="sm" type="button" variant="outline">
                                    Load the latest quarter
                                </Button>
                                <Button onClick={() => setMode("range")} size="sm" type="button" variant="outline">
                                    Load the last year
                                </Button>
                            </div>
                        )}
                        className="scroll-mt-20"
                        description={period || range
                            ? (range ? `${range.quarters} quarters, newest first: each row's quarter end beside the security.` : undefined)
                            : "The positions of one quarter's 13F report, or of a range of quarters, asked on a click."}
                        id={FILER_ANCHORS.portfolio}
                        title="13F portfolio"
                    >
                        {portfolioFilters}
                        {rangeNotice && <div className="text-muted-foreground text-xs" data-testid="range-notice" role="status">{rangeNotice}</div>}
                        {(period || range) && (
                            <SecPortfolioView
                                error={portfolio.error}
                                exportScope={`cik-${cik}`}
                                hasNextPage={Boolean(portfolio.hasNextPage)}
                                isFetchingNextPage={portfolio.isFetchingNextPage}
                                isLoading={portfolio.isLoading}
                                onMore={() => void portfolio.fetchNextPage()}
                                pages={portfolio.data?.pages ?? []}
                                range={range !== null}
                            />
                        )}
                    </Section>

                    <Section
                        actions={!search.changes && (
                            <Button onClick={() => onChange({ changes: true })} size="sm" type="button" variant="outline">
                                Load the changes
                            </Button>
                        )}
                        description={search.changes
                            ? `${range
                                ? `Current quarters from ${formatDay(range.from)} to ${range.to ? formatDay(range.to) : "the latest due quarter"}, newest first.`
                                : period ? `Current quarter ending ${formatDay(period)}.` : "Current quarter: the latest due quarter."} Each row shows the reporting dates compared.`
                            : "Changes in the manager’s reported positions between 13F reports. Each row shows the reporting dates compared."}
                        title="Position changes"
                    >
                        {search.changes && (
                            <div className="flex flex-col gap-3" data-testid="position-changes">
                                <FilterField label="Compared with">
                                    {id => (
                                        <FilterSelect
                                            aria-label="Comparison baseline"
                                            className="w-full"
                                            id={id}
                                            onValueChange={value => onChange({ comparison: value === "previous_available" ? value : undefined })}
                                            options={[
                                                { label: "The previous quarter", value: "previous" },
                                                { label: "Previous available report", value: "previous_available" },
                                            ]}
                                            value={search.comparison ?? "previous"}
                                        />
                                    )}
                                </FilterField>
                                <ChangeTypeChips onChange={types => onChange({ ctypes: changeTypesParam(types) })} value={changeTypes} />
                                <HolderChangesList
                                    exportScope={`cik-${cik}`}
                                    state={listState(changes)}
                                    subject="security"
                                />
                            </div>
                        )}
                    </Section>
                </>
            )}

            <Section className="scroll-mt-20" id={FILER_ANCHORS.filings} title="Filings">
                <SecFilingsView
                    error={filings.error}
                    form={form}
                    hasNextPage={Boolean(filings.hasNextPage)}
                    isFetchingNextPage={filings.isFetchingNextPage}
                    isLoading={filings.isLoading}
                    onFormChange={value => onChange({ form: value ?? undefined })}
                    onMore={() => void filings.fetchNextPage()}
                    onOpen={next => onChange({ docs: next.kind === "filing" ? next.accession : undefined })}
                    pages={filings.data?.pages ?? []}
                />
            </Section>

            <SecSourceDialog onClose={() => onChange({ docs: undefined })} target={target} />
        </PageContainer>
    );
}
