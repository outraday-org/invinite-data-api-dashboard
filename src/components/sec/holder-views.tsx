import type { ColumnDef } from "@tanstack/react-table";

import { Link } from "@tanstack/react-router";
import * as React from "react";

import type { ListState } from "@/lib/api/list-state";
import type {
    V2BeneficialHolder,
    V2FilerHoldingChangesResponse,
    V2Holder,
    V2HolderChange,
    V2HolderChangesResponse,
    V2HolderChangeType,
    V2HolderPosition,
    V2HolderSection,
    V2HolderSource,
    V2HoldersResponse,
} from "@/lib/api/types";

import { OwnershipPie } from "@/components/charts/ownership-pie";
import { count, money, weightText } from "@/components/sec/fund-views";
import { SecListFrame } from "@/components/sec/sec-list-frame";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { filerCikParam, SecurityLink } from "@/components/sec/security-link";
import { V2MetaLine } from "@/components/sec/v2-meta-line";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, right } from "@/components/ui/data-table";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay, formatInstant } from "@/lib/format";
import {
    HOLDER_SECTION_STATE_LABELS,
    HOLDER_SOURCE_LABELS,
    HOLDER_SOURCE_NOTES,
    holderReasonText,
} from "@/lib/sec/fund";
import { holderDistribution } from "@/lib/sec/ownership-distribution";
import { beneficialDetailsSearch, percentOfClassText, SCHEDULE_LABELS } from "@/lib/sec/ownership-forms";
import { latestProcessedFilingText } from "@/lib/sec/readiness";
import { formatNumberEn } from "@/lib/utils";

/**
 * Who holds a security (Data API 7.0, `/v1/holders`, owner decision 12; `Holder` is a union discriminated by `source`
 * since 19.0): a position row (`HolderPosition`) for 13F managers, N-PORT funds and ETF issuer files, and a slim row
 * (`BeneficialHolder`) for the 13D / 13G holders of 5 % or more (`13dg`: one row per current filing, percent of class,
 * no value). One table whose columns follow the source. Without `source=` the API answers an overview: each source's
 * top rows one after another in `data`, described by `meta.sections[]`; the sources overlap, so they are never merged
 * or summed. Pure views (state in, markup out).
 */

const day = (value: null | string | undefined) => formatDay(value);

/**
 * The holder: a 13F manager links its filer page (its 13F portfolio); a listed fund its page (`holder.symbols`); an
 * unlisted fund (no resource in the contract, decision 13) is marked "Unlisted" and links its trust's filer page
 * (`holder.cik` = the registrant), the series id in the tooltip.
 */
export function HolderCell({ holder }: { holder: V2HolderPosition["holder"] }) {
    const name = holder.name ?? holder.registrant_name ?? holder.cik ?? holder.fund_key ?? "—";

    const title = [holder.registrant_name, holder.series_id ?? holder.fund_key, holder.cik ? `CIK ${holder.cik}` : null]
        .filter(Boolean)
        .join(" · ");

    const symbol = holder.symbols.at(0);

    const cik = filerCikParam(holder.cik);

    const linkClass = "truncate font-medium underline-offset-4 hover:underline";

    let cell: React.ReactNode;

    if (holder.type === "institution" && cik) {
        cell = <Link className={linkClass} params={{ cik }} title={`13F manager · CIK ${cik}: its filer page and portfolio`} to="/sec/$cik">{name}</Link>;
    }
    else if (symbol) {
        cell = <Link className={linkClass} params={{ ticker: symbol }} title={title} to="/$ticker">{name}</Link>;
    }
    else {
        const trustTitle = [`Trust: ${holder.registrant_name ?? `CIK ${cik ?? "?"}`}`, holder.series_id ? `series ${holder.series_id}` : null].filter(Boolean).join(" · ");

        cell = (
            <>
                <SecurityLink className="truncate font-medium" security={{ cik: holder.cik }}>{name}</SecurityLink>
                {holder.type === "fund" && <Badge title="A fund without a listed ticker (e.g. a mutual fund)" variant="outline">Unlisted</Badge>}
                {holder.type === "fund" && cik && (
                    <Link className="text-muted-foreground shrink-0 underline-offset-4 hover:underline" params={{ cik }} title={trustTitle} to="/sec/$cik">
                        trust
                    </Link>
                )}
            </>
        );
    }

    // A max width: a long fund name truncates instead of widening the (pinned) first column.
    return (
        <div className="flex max-w-40 min-w-0 items-center gap-2 sm:max-w-56">
            {cell}
            {holder.issuer_file_as_of && (
                <Badge title="This fund also has an issuer holdings file, a fresher source than its N-PORT report" variant="outline">
                    {`Issuer file ${formatDay(holder.issuer_file_as_of)}`}
                </Badge>
            )}
        </div>
    );
}

function HolderTickers({ holder }: { holder: V2HolderPosition["holder"] }) {
    if (holder.symbols.length === 0) return <>{holder.class_tickers?.join(", ") || "—"}</>;

    return (
        <>
            {holder.symbols.map((symbol, index) => (
                <React.Fragment key={symbol}>
                    {index > 0 && ", "}
                    <SecurityLink security={{ symbol }}>{symbol}</SecurityLink>
                </React.Fragment>
            ))}
        </>
    );
}

/** "SH · Put": the unit and an option's side. */
export const sharesTypeText = (row: Pick<V2HolderPosition, "put_call" | "shares_type">) => [row.shares_type, row.put_call].filter(Boolean).join(" · ") || "—";

/** A cell of the position sources (13F, N-PORT, issuer files); a 13D / 13G row never sits in their tables ("—"). */
const positionCell = (render: (row: V2HolderPosition) => React.ReactNode) => ({ row }: { row: { original: V2Holder } }) =>
    (row.original.source === "13dg" ? "—" : render(row.original));

/** A cell of the 13D / 13G source; a position row never sits in its table ("—"). */
const beneficialCell = (render: (row: V2BeneficialHolder) => React.ReactNode) => ({ row }: { row: { original: V2Holder } }) =>
    (row.original.source === "13dg" ? render(row.original) : "—");

const AS_OF: ColumnDef<V2Holder> = { cell: ({ row }) => day(row.original.as_of), header: "As of", id: "as_of" };

const FILED: ColumnDef<V2Holder> = { cell: ({ row }) => day(row.original.filing_date), header: "Filed", id: "filing_date" };

/**
 * When EDGAR accepted the 13F filing (`accepted_at`, Data API 19.0): the instant, else "Filing date only" (a 13F loaded
 * from the SEC data set states its filing date only, `acceptance_precision` `filing_date_only`).
 */
export function AcceptedCell({ acceptedAt }: { acceptedAt: null | string | undefined }) {
    return acceptedAt
        ? <span className="whitespace-nowrap tabular-nums">{formatInstant(acceptedAt)}</span>
        : <span className="text-muted-foreground" title="Only the filing date is known (a 13F loaded from the SEC data set)">Filing date only</span>;
}

const ACCEPTED: ColumnDef<V2Holder> = {
    cell: positionCell(row => <AcceptedCell acceptedAt={row.accepted_at} />),
    header: () => <span title="When EDGAR accepted the 13F filing">Accepted</span>,
    id: "accepted_at",
};

const HOLDER: ColumnDef<V2Holder> = { cell: positionCell(row => <HolderCell holder={row.holder} />), header: "Holder", id: "holder" };

const TICKERS: ColumnDef<V2Holder> = { cell: positionCell(row => <HolderTickers holder={row.holder} />), header: "Tickers", id: "tickers" };

const SHARES: ColumnDef<V2Holder> = {
    cell: ({ row }) => right(count(row.original.shares)),
    header: () => <div className="text-right">Shares</div>,
    id: "shares",
};

const SHARES_TYPE: ColumnDef<V2Holder> = { cell: positionCell(row => sharesTypeText(row)), header: "Unit", id: "shares_type" };

const VALUE: ColumnDef<V2Holder> = {
    cell: positionCell(row => right(money(row.value_usd))),
    header: () => <div className="text-right">Value</div>,
    id: "value_usd",
};

const WEIGHT: ColumnDef<V2Holder> = {
    cell: positionCell(row => right(weightText(row.weight_pct))),
    header: () => <div className="text-right">% of fund</div>,
    id: "weight_pct",
};

const DISCRETION_LABELS: Record<string, string> = { DFND: "Shared (defined)", OTR: "Shared (other)", SOLE: "Sole" };

/** 13F investment discretion as filed (`SOLE`, `DFND`, `OTR`) in words; an unknown code stays as filed. */
export const discretionText = (code: null | string | undefined) => (code ? (DISCRETION_LABELS[code] ?? code) : "—");

/** 13F voting authority (shares): "Sole 1,200 · Shared 0 · None 300"; null on N-PORT and issuer-file rows (exact: a title, `/sec/$cik`). */
export function votingText(voting: V2HolderPosition["voting_authority"]): string {
    if (!voting) return "—";

    const parts: Array<[string, null | number]> = [["Sole", voting.sole], ["Shared", voting.shared], ["None", voting.none]];

    return parts.map(([label, value]) => `${label} ${count(value)}`).join(" · ");
}

const DISCRETION: ColumnDef<V2Holder> = { cell: positionCell(row => discretionText(row.investment_discretion)), header: "Discretion", id: "investment_discretion" };

const compactShares = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3, notation: "compact" });

/** One share count of the voting cell, compact to 3 digits ("1.39B", "542M"); none stated = "—". */
const compactCount = (value: null | number) => (value == null || !Number.isFinite(value) ? "—" : compactShares.format(value));

const VOTING_ORDER = "Voting authority in shares: sole · shared · none";

/**
 * The three voting authorities in one cell (ui-redesign task 8: the spelled-out "Sole … · Shared … · None …" was the
 * widest cell of the 13F table): three right-aligned compact numbers on a fixed grid, so they align from row to row; the
 * exact counts in the cell's title and as its screen-reader text (the header names the order the same way).
 */
export function VotingCell({ voting }: { voting: V2HolderPosition["voting_authority"] }) {
    if (!voting) return <span>—</span>;

    const exact = votingText(voting);

    return (
        <div className="grid grid-cols-[repeat(3,3rem)] justify-end gap-x-1 text-right tabular-nums" title={exact}>
            <span className="sr-only">{exact}</span>
            <span aria-hidden>{compactCount(voting.sole)}</span>
            <span aria-hidden>{compactCount(voting.shared)}</span>
            <span aria-hidden>{compactCount(voting.none)}</span>
        </div>
    );
}

const VOTING: ColumnDef<V2Holder> = {
    cell: positionCell(row => <VotingCell voting={row.voting_authority} />),
    header: () => (
        <div className="grid grid-cols-[repeat(3,3rem)] justify-end gap-x-1 text-right" title={VOTING_ORDER}>
            <span className="sr-only">Voting authority (sole, shared, none)</span>
            <span aria-hidden>Sole</span>
            <span aria-hidden>Shared</span>
            <span aria-hidden>None</span>
        </div>
    ),
    id: "voting_authority",
};

/** The filing's EDGAR index page (13F, N-PORT); an issuer file has none. */
export function FilingLink({ url }: { url: null | string | undefined }) {
    // Only an EDGAR page is linked (the URL comes from the API; never a script or another host).
    if (!url?.startsWith("https://www.sec.gov/")) return <span>—</span>;

    return (
        <a className="text-primary underline-offset-4 hover:underline" href={url} rel="noopener noreferrer" target="_blank" title="The filing on SEC EDGAR">
            EDGAR
        </a>
    );
}

const FILING: ColumnDef<V2Holder> = { cell: ({ row }) => <FilingLink url={row.original.filing_url} />, header: "Filing", id: "filing_url" };

/**
 * A 13D / 13G holder: the first reporting person of the cover pages (its filer page when it has an EDGAR CIK), "+ n"
 * for the other members of a group (one row per filing: a group's members state the group's holding, never added).
 */
export function BeneficialHolderCell({ row }: { row: V2BeneficialHolder }) {
    const cik = filerCikParam(row.holder.cik);

    const name = row.holder.name?.trim() || (cik ? `CIK ${cik}` : "—");

    const others = row.group_size - 1;

    return (
        <div className="flex max-w-40 min-w-0 items-center gap-2 sm:max-w-56">
            {cik
                ? <Link className="truncate font-medium underline-offset-4 hover:underline" params={{ cik }} title={`Reporting person · CIK ${cik}: its filer page`} to="/sec/$cik">{name}</Link>
                : <span className="truncate font-medium">{name}</span>}
            {others > 0 && (
                <Badge title={`A group of ${row.group_size} reporting persons; the percent is the group's, not a sum`} variant="outline">
                    {`+${others} in group`}
                </Badge>
            )}
        </div>
    );
}

/** The holder's current filings on the company with every reporting person (`details` → `/ownership-filings`). */
export function BeneficialDetailsLink({ details }: { details: string }) {
    const search = beneficialDetailsSearch(details);

    if (!search) return <span>—</span>;

    return (
        <Link className="text-primary underline-offset-4 hover:underline" search={search} title="The filing with every reporting person and item" to="/ownership-filings">
            Details
        </Link>
    );
}

const BENEFICIAL_HOLDER: ColumnDef<V2Holder> = { cell: beneficialCell(row => <BeneficialHolderCell row={row} />), header: "Holder", id: "holder" };

const SCHEDULE: ColumnDef<V2Holder> = {
    cell: beneficialCell(row => <Badge variant={row.schedule === "13D" ? "secondary" : "outline"}>{SCHEDULE_LABELS[row.schedule]}</Badge>),
    header: "Schedule",
    id: "schedule",
};

const PERCENT_OF_CLASS: ColumnDef<V2Holder> = {
    cell: beneficialCell(row => right(percentOfClassText(row.percent_of_class))),
    header: () => <div className="text-right">% of class</div>,
    id: "percent_of_class",
};

const EVENT_DATE: ColumnDef<V2Holder> = {
    cell: ({ row }) => day(row.original.as_of),
    header: () => <span title="The date of the event that required the filing">Event date</span>,
    id: "as_of",
};

const FILED_ACCEPTED: ColumnDef<V2Holder> = {
    cell: ({ row }) => <span title={row.original.accepted_at ? `Accepted ${formatInstant(row.original.accepted_at)}` : undefined}>{day(row.original.filing_date)}</span>,
    header: "Filed",
    id: "filing_date",
};

const DETAILS: ColumnDef<V2Holder> = { cell: beneficialCell(row => <BeneficialDetailsLink details={row.details} />), header: "Details", id: "details" };

/**
 * The columns of one source, the holder first (pinned while the table is cut): 13F has no fund weight or tickers; an
 * issuer file has no filing; a 13D / 13G holder has a percent of class instead of a value.
 */
export const HOLDER_COLUMNS: Record<V2HolderSource, Array<ColumnDef<V2Holder>>> = {
    "13dg": [BENEFICIAL_HOLDER, SCHEDULE, PERCENT_OF_CLASS, SHARES, EVENT_DATE, FILED_ACCEPTED, FILING, DETAILS],
    "13f": [HOLDER, AS_OF, FILED, ACCEPTED, SHARES, SHARES_TYPE, VALUE, DISCRETION, VOTING, FILING],
    "issuer_file": [HOLDER, AS_OF, TICKERS, SHARES, VALUE, WEIGHT],
    "nport": [HOLDER, AS_OF, FILED, TICKERS, SHARES, SHARES_TYPE, VALUE, WEIGHT, FILING],
};

const EMPTY_TEXT: Record<V2HolderSource, string> = {
    "13dg": "No current Schedule 13D / 13G filing names a holder of 5 % or more of this security.",
    "13f": "No institutional holders reported for this quarter.",
    "issuer_file": "No ETF with an issuer holdings file holds this security.",
    "nport": "No fund reported this security in its latest N-PORT report.",
};

/** The scope line of the issuer-file source: never presented as complete (only ETFs with an issuer file). */
function issuerFileNote(meta: undefined | V2HoldersResponse["meta"]): string {
    const funds = meta?.funds_with_issuer_file;

    return `Daily, from the issuer holdings files of ${funds == null ? "the ETFs in scope" : `${formatNumberEn(funds)} ETFs`} — not every ETF. The Funds (N-PORT) tab lists the funds known from their N-PORT reports.`;
}

/**
 * The full list of ONE source (`/v1/holders?symbol=&source=`), by cursor. `range` = a 13F quarter range (Data API 15.4):
 * the holders of every quarter, newest quarter first (the As of column is the row's quarter), each quarter that is not
 * complete named by its own notice; no share pie (it would add up several quarters). `historyLink` = a cell opening a
 * manager's change history.
 */
export function HoldersList({
    exportScope,
    historyLink,
    range = false,
    source,
    state,
}: {
    exportScope?: string;
    historyLink?: (cik: string) => React.ReactNode;
    range?: boolean;
    source: V2HolderSource;
    state: ListState<V2HoldersResponse>;
}) {
    const meta = state.pages.at(0)?.meta;

    const reason = holderReasonText(meta?.reason, source);

    const note = source === "issuer_file" ? [issuerFileNote(meta), reason].filter(Boolean).join(" ") : reason;

    const columns = React.useMemo(() => (historyLink
        ? [...HOLDER_COLUMNS[source], { cell: ({ row }) => (row.original.holder.cik ? historyLink(row.original.holder.cik) : "—"), header: "Changes", id: "history" } satisfies ColumnDef<V2Holder>]
        : HOLDER_COLUMNS[source]), [historyLink, source]);

    return (
        <div>
            {!range && source !== "13dg" && state.pages.some(page => page.data.length > 0) && <HolderPie rows={state.pages.flatMap(page => page.data)} />}
            <SecListFrame<V2Holder>
                columns={columns}
                emptyText={range ? "No institutional holders reported in these quarters." : EMPTY_TEXT[source]}
                errorTitle={`Failed to load the ${HOLDER_SOURCE_LABELS[source]} holders`}
                exportConfig={exportScope ? { dataset: `holders-${source}`, scope: exportScope } : undefined}
                note={note && <div className="text-muted-foreground text-xs" data-testid="holders-note">{note}</div>}
                operationId="listHolders"
                researchView={source === "13f" ? "holders" : undefined}
                state={state}
            />
        </div>
    );
}

function HolderPie({ rows }: { rows: ReadonlyArray<V2Holder> }) {
    return (
        <OwnershipPie
            description="Share of comparable, positive share positions loaded for this source and these filters. Not a percentage of shares outstanding. Options, principal and other units are excluded. Dates and coverage are stated with the table; load more to include more holders."
            rows={holderDistribution(rows)}
            title="Reported share distribution"
        />
    );
}

export const CHANGE_TYPE_LABELS: Record<V2HolderChangeType, string> = {
    added: "Added",
    new: "New position",
    reduced: "Reduced",
    sold_out: "Sold out",
    unchanged: "Unchanged",
};

/** `shares_change_pct` is a fraction (+1 = a new position, −1 = sold out). */
export function changePercentText(fraction: null | number) {
    if (fraction === null || !Number.isFinite(fraction)) return "—";

    const percent = fraction * 100;

    return `${percent > 0 ? "+" : ""}${formatNumberEn(percent, { maximumFractionDigits: 2 })}%`;
}

/** A held security: its ticker (links its page, else its issuer's filer page) and its name. */
export function HeldSecurityCell({ className = "truncate", security }: { className?: string; security: V2HolderPosition["security"] }) {
    return (
        <div className={className}>
            <SecurityLink className="font-medium" security={security}>{security.symbol ?? security.name ?? "—"}</SecurityLink>
            {security.symbol && security.name && <SecurityLink className="text-muted-foreground" security={security}>{` · ${security.name}`}</SecurityLink>}
        </div>
    );
}

/** The other side of a change: the manager (a security's holders) or the security (a manager's positions). */
const CHANGE_SUBJECT_COLUMNS: Record<"holder" | "security", ColumnDef<V2HolderChange>> = {
    holder: { cell: ({ row }) => <HolderCell holder={row.original.holder} />, header: "Institution", id: "holder" },
    security: {
        cell: ({ row }) => <HeldSecurityCell className="max-w-40 truncate sm:max-w-56" security={row.original.security} />,
        header: "Security",
        id: "security",
    },
};

/** Use only the dates returned on the row; an explicitly unknown actual endpoint is not a legacy date. */
function comparedPeriods(row: V2HolderChange) {
    const hasActualCurrent = "period_end" in row;

    const hasActualPrior = "prior_period_end" in row;

    const current = hasActualCurrent ? row.period_end : row.as_of;

    const prior = hasActualPrior ? row.prior_period_end : row.prior_as_of;

    const to = typeof current === "string" && current ? current : null;

    const from = typeof prior === "string" && prior ? prior : null;

    // Legacy responses can carry a computed delta without stating the comparison date. Keep those values as served.
    const canShowChange = (!hasActualCurrent && !hasActualPrior) || (from !== null && to !== null && from < to);

    return {
        canShowChange,
        canShowCurrent: !hasActualCurrent || to !== null,
        canShowPrior: !hasActualPrior || from !== null,
        from,
        to,
    };
}

function ComparisonDate({ value }: { value: null | string }) {
    return value ? <time dateTime={value}>{day(value)}</time> : <span className="text-muted-foreground">Unknown</span>;
}

function ComparisonInterval({ change }: { change: V2HolderChange }) {
    const { from, to } = comparedPeriods(change);

    return (
        <div className="flex flex-col gap-y-0.5 sm:flex-row sm:gap-x-1">
            <ComparisonDate value={from} />
            <span className="inline-flex gap-x-1">
                <span aria-hidden>→</span>
                <span className="sr-only">to</span>
                <ComparisonDate value={to} />
            </span>
        </div>
    );
}

/** Put each row's interval next to its subject, before the scrollable measures. */
function changeColumns(subject: "holder" | "security"): Array<ColumnDef<V2HolderChange>> {
    return [
        CHANGE_SUBJECT_COLUMNS[subject],
        { cell: ({ row }) => <ComparisonInterval change={row.original} />, header: "Comparison period", id: "comparison_period" },
        { cell: ({ row }) => comparedPeriods(row.original).canShowChange ? CHANGE_TYPE_LABELS[row.original.type] : "Unavailable", header: "Type", id: "type" },
        ...CHANGE_VALUE_COLUMNS,
        {
            cell: ({ row }) => <span title={row.original.accepted_at ? `Accepted ${formatInstant(row.original.accepted_at)}` : undefined}>{day(row.original.filing_date)}</span>,
            header: "Filed",
            id: "filing_date",
        },
    ];
}

function changeMeasure(row: V2HolderChange, formatted: string) {
    return right(comparedPeriods(row).canShowChange ? formatted : "—");
}

const CHANGE_VALUE_COLUMNS: Array<ColumnDef<V2HolderChange>> = [
    {
        cell: ({ row }) => changeMeasure(row.original, money(row.original.value_change_usd)),
        header: () => <div className="text-right">Change $</div>,
        id: "value_change_usd",
    },
    {
        cell: ({ row }) => changeMeasure(row.original, count(row.original.shares_change)),
        header: () => <div className="text-right">Change shares</div>,
        id: "shares_change",
    },
    {
        cell: ({ row }) => changeMeasure(row.original, changePercentText(row.original.shares_change_pct)),
        header: () => <div className="text-right">Change %</div>,
        id: "shares_change_pct",
    },
    {
        cell: ({ row }) => right(comparedPeriods(row.original).canShowCurrent ? count(row.original.shares) : "—"),
        header: () => <div className="text-right">New position</div>,
        id: "shares",
    },
    {
        cell: ({ row }) => right(comparedPeriods(row.original).canShowPrior ? count(row.original.shares_prior) : "—"),
        header: () => <div className="text-right">Old position</div>,
        id: "shares_prior",
    },
    {
        cell: ({ row }) => right(comparedPeriods(row.original).canShowCurrent ? money(row.original.value_usd) : "—"),
        header: () => <div className="text-right">Value</div>,
        id: "value_usd",
    },
    {
        cell: ({ row }) => sharesTypeText(row.original),
        header: "Unit",
        id: "shares_type",
    },
];

const HOLDER_CHANGE_COLUMNS = changeColumns("holder");

const FILER_CHANGE_COLUMNS = changeColumns("security");

/**
 * 13F position changes between reporting dates: a security's holders (`/v1/holder-changes`, `subject` holder) or one
 * manager's positions (`/v1/filers/{cik}/holding-changes`, `subject` security).
 */
export function HolderChangesList({
    exportScope,
    state,
    subject = "holder",
}: {
    exportScope?: string;
    state: ListState<V2FilerHoldingChangesResponse | V2HolderChangesResponse>;
    subject?: "holder" | "security";
}) {
    return (
        <SecListFrame<V2HolderChange>
            columns={subject === "holder" ? HOLDER_CHANGE_COLUMNS : FILER_CHANGE_COLUMNS}
            emptyText="No position changes for these filters."
            errorTitle="Failed to load the 13F changes"
            exportConfig={exportScope ? { dataset: subject === "holder" ? "holder-changes" : "position-changes", scope: exportScope } : undefined}
            operationId={subject === "holder" ? "listHolderChanges" : "listFilerHoldingChanges"}
            researchView="changes"
            state={state}
        />
    );
}

/** "12 shown of 774", "25 shown, more available", "3 holders". */
export function sectionCountText(section: V2HolderSection): string {
    if (section.total != null && section.total > section.rows) return `${formatNumberEn(section.rows)} shown of ${formatNumberEn(section.total)}`;

    if (section.has_more) return `${formatNumberEn(section.rows)} shown, more available`;

    return `${formatNumberEn(section.rows)} ${section.rows === 1 ? "holder" : "holders"}`;
}

/**
 * One source of the overview (a `Section`): the source as its title, the state badge, as-of and count as its meta line,
 * the source note and reason, "Show all" as its action, then the top rows.
 */
function HolderSectionView({ onShowAll, rows, section }: { onShowAll: (source: V2HolderSource) => void; rows: Array<V2Holder>; section: V2HolderSection }) {
    const reason = holderReasonText(section.reason, section.source);

    const answered13f = section.source === "13f" && (section.state === "complete" || section.state === "partial" || section.state === "pending");

    const latestFiling = answered13f ? latestProcessedFilingText(section.latest_processed_filing_date) : null;

    return (
        <div data-testid={`holders-section-${section.source}`}>
            <Section
                actions={section.has_more && (
                    <Button onClick={() => onShowAll(section.source)} size="sm" type="button" variant="outline">
                        Show all
                    </Button>
                )}
                description={(
                    <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                            <Badge variant={section.state === "complete" ? "secondary" : "outline"}>{HOLDER_SECTION_STATE_LABELS[section.state]}</Badge>
                            {section.as_of && <span>{`as of ${formatDay(section.as_of)}`}</span>}
                            {latestFiling && <span>{latestFiling}</span>}
                            <span className="tabular-nums">{sectionCountText(section)}</span>
                        </div>
                        <div>{HOLDER_SOURCE_NOTES[section.source]}</div>
                        {reason && <div>{reason}</div>}
                    </div>
                )}
                title={HOLDER_SOURCE_LABELS[section.source]}
            >
                {answered13f && (section.state === "partial" || section.state === "pending") && <SecReadinessNotice coverage={{ state: section.state }} researchView="holders" />}
                {rows.length > 0 && section.source !== "13dg" && <HolderPie rows={rows} />}
                {rows.length > 0 && (
                    <DataTable
                        columns={HOLDER_COLUMNS[section.source]}
                        emptyIsGenuine={false}
                        emptyText=""
                        isLoading={false}
                        rows={rows}
                    />
                )}
            </Section>
        </div>
    );
}

/**
 * The overview (`/v1/holders?symbol=` without `source`, owner decision 12): one block per `meta.sections[]` entry in
 * the API's order, each with its own state, as-of and count — never one merged list. "Show all" opens that source's
 * full list (`onShowAll`).
 */
export function HoldersOverview({ onShowAll, state }: { onShowAll: (source: V2HolderSource) => void; state: ListState<V2HoldersResponse> }) {
    const { error, isLoading, pages } = state;

    if (error && pages.length === 0) return <SecReadinessNotice error={error} title="Failed to load the holders" />;

    // Shaped like a source's section: title, meta line, table.
    if (isLoading && pages.length === 0) {
        return (
            <div aria-busy className="flex flex-col gap-3" data-testid="holders-overview-loading">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-72" />
                <Skeleton className="h-48 w-full" />
            </div>
        );
    }

    const page = pages.at(0);

    if (!page) return null;

    const sections = page.meta.sections ?? [];

    return (
        <div className="flex flex-col gap-8" data-testid="holders-overview">
            <V2MetaLine meta={{ pinned_at: page.meta.pinned_at }} />
            {sections.map(section => (
                <HolderSectionView
                    key={section.source}
                    onShowAll={onShowAll}
                    rows={page.data.filter(row => row.source === section.source)}
                    section={section}
                />
            ))}
        </div>
    );
}
