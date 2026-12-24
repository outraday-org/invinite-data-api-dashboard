import { Link } from "@tanstack/react-router";
import * as React from "react";

import type { VisibleQualityFlags } from "@/components/financials-presentation/formula-breakdown";
import type { FilingDocumentTarget } from "@/components/sec/filing-document-dialog";
import type { DropdownSelectGroup, DropdownSelectOption } from "@/components/ui/dropdown-select";
import type { SegmentedOption } from "@/components/ui/segmented-buttons";
import type { V2IpoFinancialsOptions } from "@/lib/api/queries";
import type {
    V2FormulaSourceCell,
    V2Ipo,
    V2IpoFinancialBasis,
    V2IpoFinancialFact,
    V2IpoFinancialPeriod,
    V2IpoFinancials,
    V2IpoFinancialStatement,
} from "@/lib/api/types";

import {
    FormulaBreakdown,
    proofStatusLabel,
    QualityBadge,
    QualityCellMarker,
    qualityDescription,
    QualityLegend,
    ReasonCodesNotice,
    SourceCellDetails,
    sourceKindLabel,
} from "@/components/financials-presentation/formula-breakdown";
import { FilingDocumentDialog } from "@/components/sec/filing-document-dialog";
import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { SegmentedButtons } from "@/components/ui/segmented-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { SwitchControl } from "@/components/ui/switch-control";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useIpoFinancials } from "@/lib/api/queries";
import { buildProofModel } from "@/lib/financials/formula-terms";
import { formatDay, formatInstant } from "@/lib/format";

import type { FormattedIpoValue, IpoFilingOption } from "./ipo-statement-rows";

import {
    buildIpoStatementRows,
    computeIpoStatementScales,
    formatIpoDecimalValue,
    formatIpoExactValue,
    ipoFactUnitKind,
    ipoFilingOptions,
    ipoNativeWindow,
    ipoPeriodKey,
    ipoPeriodMetaLabels,
    ipoScaleNote,
    ipoStatementCurrencies,
} from "./ipo-statement-rows";

const STATEMENTS = [
    ["income", "Income statement"],
    ["balance", "Balance sheet"],
    ["cash_flow", "Cash flow statement"],
] as const satisfies ReadonlyArray<readonly [V2IpoFinancialStatement, string]>;

const SOURCE_LABELS = {
    arelle: "XBRL (Arelle)",
    fsn: "SEC Financial Statement and Notes data",
    html: "Prospectus HTML",
    inline_xbrl: "Inline XBRL",
} satisfies Record<V2IpoFinancialPeriod["source"]["kind"], string>;

type Gap = NonNullable<V2IpoFinancials["coverage_gaps"]>[number];

const GAP_LABELS = {
    missing_comparable_balance: "Comparable balance not stated",
    unknown_duration_start: "Duration start not stated",
    unknown_opening_cash_date: "Opening cash date not stated",
    unproved_statement_window: "Statement window not verified",
} satisfies Record<Gap["code"], string>;

const BALANCE_BASIS_LABELS = { annual: "Annual balance", interim: "Interim balance" } as const;

const ACCOUNTING_STANDARD_LABELS: Record<string, string> = {
    ifrs: "IFRS",
    unknown: "Accounting standard not established",
    us_gaap: "US GAAP",
};

const AUDIT_STATUS_LABELS: Record<string, string> = {
    audited: "Audited",
    unaudited: "Unaudited",
    unknown: "Audit status not established",
};

const PERIOD_BASIS_LABELS: Record<string, string> = {
    annual: "Annual",
    inception: "Inception window",
    interim: "Interim",
    unknown: "Period basis not established",
};

const ACCESSION_PATTERN = /^(\d{10}-\d{2}-\d{6}|\d{18})$/u;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

type SelectedCell = {
    fact: V2IpoFinancialFact;
    formatted: FormattedIpoValue;
    period: V2IpoFinancialPeriod;
    trigger: HTMLButtonElement | null;
};

function FilingLink({ accession }: { accession: string }) {
    return <Link className="underline underline-offset-4" params={{ accession }} to="/filings/$accession">{accession}</Link>;
}

function windowText(window: NonNullable<Gap["window"]>) {
    if (window.period_kind === "instant")
        return `As of ${formatDay(window.period_end)}${window.balance_basis ? ` (${BALANCE_BASIS_LABELS[window.balance_basis]})` : ""}`;

    return [
        window.period_start === null ? `Ending ${formatDay(window.period_end)} (start not stated)` : `${formatDay(window.period_start)} – ${formatDay(window.period_end)}`,
        window.duration_months == null ? null : `${window.duration_months} months`,
    ].filter(Boolean).join(" · ");
}

/** The second line of a column head: the balance basis, else the duration and its start. */
function periodSubline(period: V2IpoFinancialPeriod) {
    if (period.period_kind === "instant") return period.balance_basis ? BALANCE_BASIS_LABELS[period.balance_basis] : "Balance";

    const months = period.duration_months === null ? null : `${period.duration_months} ${period.duration_months === 1 ? "month" : "months"}`;

    const start = period.period_start === null ? "Start not stated" : `from ${formatDay(period.period_start)}`;

    return [months, start].filter(Boolean).join(" · ");
}

function CoverageGaps({ gaps }: { gaps: NonNullable<V2IpoFinancials["coverage_gaps"]> }) {
    if (gaps.length === 0) return null;

    return (
        <Section title="Prospectus coverage gaps">
            <ul className="flex flex-col gap-2 text-sm">
                {gaps.map(gap => (
                    <li key={JSON.stringify(gap)}>
                        {`${GAP_LABELS[gap.code]} · ${STATEMENTS.find(([kind]) => kind === gap.statement)?.[1]} · `}
                        <FilingLink accession={gap.accession} />
                        {gap.window && ` · ${windowText(gap.window)}`}
                    </li>
                ))}
            </ul>
        </Section>
    );
}

function UndatedPositions({
    onOpenFiling,
    periods,
}: {
    onOpenFiling: (accession: string, title: string, sourceCell?: V2FormulaSourceCell) => void;
    periods: ReadonlyArray<V2IpoFinancialPeriod>;
}) {
    const positions = periods.flatMap(period => (period.undated_positions ?? []).map(cell => ({ cell, period })));

    if (positions.length === 0) return null;

    return (
        <Section title="Undated opening cash">
            <p className="text-sm text-muted-foreground">Observed in the filing, but not included in dated statement facts or totals.</p>
            <ul className="mt-2 flex flex-col gap-2 text-sm">
                {positions.map(({ cell, period }) => {
                    const label = cell.label ?? cell.concept;

                    return (
                        <li className="flex flex-col gap-1" key={JSON.stringify([ipoPeriodKey(period), cell.order])}>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium tabular-nums">{`${label}: ${cell.value} ${cell.unit}`}</span>
                                <QualityBadge quality={cell.quality} />
                                {cell.proof_status !== "complete" && (
                                    <Badge variant="outline">{proofStatusLabel(cell.proof_status)}</Badge>
                                )}
                            </div>
                            <div className="text-xs text-muted-foreground">
                                {"Opening date not stated · "}
                                <FilingLink accession={cell.citation.accession} />
                                {` · Printed position ${cell.citation.order} · Cash-flow window ${windowText(period)}`}
                                {cell.source_cell && (
                                    <>
                                        {" · "}
                                        <button
                                            className="text-primary underline underline-offset-4"
                                            onClick={() => onOpenFiling(cell.citation.accession, `${label} (undated opening cash)`, cell.source_cell)}
                                            type="button"
                                        >
                                            Open source exhibit
                                        </button>
                                    </>
                                )}
                            </div>
                            {cell.source_cell && <SourceCellDetails sourceCell={cell.source_cell} />}
                            {cell.reason_codes.length > 0 && <ReasonCodesNotice reasonCodes={cell.reason_codes} />}
                        </li>
                    );
                })}
            </ul>
        </Section>
    );
}

function CellProofDrawer({
    cik,
    onClose,
    onOpenFiling,
    selected,
    withFormulaRequested,
}: {
    cik: null | string;
    onClose: () => void;
    onOpenFiling: (accession: string, title: string, sourceCell?: V2FormulaSourceCell) => void;
    selected: SelectedCell;
    withFormulaRequested: boolean;
}) {
    const { fact, formatted, period } = selected;

    const closeRef = React.useRef<HTMLButtonElement>(null);

    React.useEffect(() => {
        closeRef.current?.focus();
    }, [selected]);

    const label = fact.label?.trim() || fact.concept;

    const proofModel = React.useMemo(
        () => (fact.formula ? buildProofModel(fact.formula) : null),
        [fact.formula],
    );

    const nativeWin = ipoNativeWindow(fact);

    const unitSuffix = fact.currency ? ` ${fact.currency}` : fact.unit ? ` ${fact.unit}` : "";

    return (
        <section
            aria-label={`Explanation for ${label}`}
            className="flex min-w-0 flex-col gap-3 rounded-lg border p-4"
            data-testid="ipo-cell-proof"
        >
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold break-words">{label}</h3>
                        <QualityBadge quality={fact.quality} />
                        <Badge variant="outline">{proofStatusLabel(fact.proof_status)}</Badge>
                    </div>
                    <p className="text-muted-foreground text-xs">
                        {`${period.source.form} · ${windowText(period)}`}
                        {nativeWin ? ` · Cell window: ${nativeWin}` : ""}
                    </p>
                </div>
                <button className={buttonVariants({ size: "sm", variant: "outline" })} onClick={onClose} ref={closeRef} type="button">Close proof</button>
            </div>

            <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
                <div>
                    <dt className="text-muted-foreground">Normalized / exact value</dt>
                    <dd className="font-medium tabular-nums" data-testid="ipo-proof-exact-value">
                        {`${formatIpoExactValue(fact.value)}${unitSuffix}`}
                        {formatted.text !== formatIpoExactValue(fact.value) && (
                            <span className="text-muted-foreground ml-1.5">{`(table displays ${formatted.text})`}</span>
                        )}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Original as printed / filed</dt>
                    <dd className="tabular-nums" data-testid="ipo-proof-original-value">
                        {fact.source_cell?.printed_text
                            ? `"${fact.source_cell.printed_text}"`
                            : `${fact.value}${fact.unit ? ` ${fact.unit}` : ""}`}
                        {fact.scale != null && <span className="text-muted-foreground ml-1.5">{`(table scale 10^${fact.scale})`}</span>}
                        {fact.sign_adjustment != null && fact.sign_adjustment !== 1 && (
                            <span className="text-muted-foreground ml-1.5">{`(sign × ${fact.sign_adjustment})`}</span>
                        )}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Evidenced origin</dt>
                    <dd>{sourceKindLabel(fact.source_kind)}</dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Source adapter & filing</dt>
                    <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span>{SOURCE_LABELS[period.source.kind]}</span>
                        <span>·</span>
                        <FilingLink accession={period.source.accession} />
                        <button
                            className="text-primary underline underline-offset-4"
                            onClick={() => onOpenFiling(period.source.accession, `${label} (${period.source.form})`, fact.source_cell)}
                            type="button"
                        >
                            {fact.source_cell?.version_ref ? "Open source exhibit" : "Open source filing"}
                        </button>
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Identity & unit</dt>
                    <dd className="break-all">
                        {fact.metric_id ? `${fact.metric_id} · ` : ""}
                        {fact.concept}
                        {` · ${fact.unit_kind} (${fact.currency ?? fact.unit})`}
                    </dd>
                </div>
                {(fact.accounting_standard || fact.audit_status || fact.period_basis || fact.parent_attribution || fact.share_class || fact.cash_boundary) && (
                    <div>
                        <dt className="text-muted-foreground">Filing qualifiers</dt>
                        <dd>
                            {[
                                fact.accounting_standard ? ACCOUNTING_STANDARD_LABELS[fact.accounting_standard] ?? fact.accounting_standard : null,
                                fact.audit_status ? AUDIT_STATUS_LABELS[fact.audit_status] ?? fact.audit_status : null,
                                fact.period_basis ? PERIOD_BASIS_LABELS[fact.period_basis] ?? fact.period_basis : null,
                                fact.parent_attribution ? `Entity: ${fact.parent_attribution}` : null,
                                fact.share_class ? `Share class: ${fact.share_class}` : null,
                                fact.cash_boundary ? `Cash boundary: ${fact.cash_boundary}` : null,
                            ].filter(Boolean).join(" · ")}
                        </dd>
                    </div>
                )}
            </dl>

            {fact.source_cell
                ? <SourceCellDetails sourceCell={fact.source_cell} />
                : fact.source_kind === "html"
                    ? <p className="text-muted-foreground text-xs" data-testid="ipo-missing-source-cell">Exact HTML cell coordinates unavailable; no cell anchor fabricated.</p>
                    : null}

            {fact.reason_codes.length > 0 && <ReasonCodesNotice reasonCodes={fact.reason_codes} />}

            {fact.formula && proofModel && (
                <div className="border-t pt-3">
                    {/* Never pass onOpenValue: IPO operands must never query listed-company endpoints. */}
                    <FormulaBreakdown
                        cik={cik}
                        displayedText={formatted.text}
                        onOpenFiling={(accession, sourceCell) => onOpenFiling(accession, `${label} operand`, sourceCell)}
                        proof={proofModel}
                    />
                </div>
            )}

            {fact.formula && !proofModel && (
                <p className="text-muted-foreground text-xs">Served formula proof could not be validated.</p>
            )}

            {!fact.formula && fact.quality !== "reported" && (
                <p className="text-muted-foreground text-xs" data-testid="ipo-no-formula-note">
                    {!withFormulaRequested && (fact.quality === "calculated" || fact.quality === "estimated")
                        ? "Turn on \"Formula proof\" above to inspect the full calculation operands for this derived value."
                        : fact.quality === null
                            ? "Quality is unknown because the filing did not provide sufficient verified evidence."
                            : "No formula proof was served for this cell."}
                </p>
            )}
        </section>
    );
}

function StatementTable({
    label,
    onSelectCell,
    periods,
}: {
    label: string;
    onSelectCell: (cell: SelectedCell) => void;
    periods: ReadonlyArray<V2IpoFinancialPeriod>;
}) {
    const rows = React.useMemo(() => buildIpoStatementRows(periods), [periods]);

    const scales = React.useMemo(() => computeIpoStatementScales(periods), [periods]);

    const currencies = React.useMemo(() => ipoStatementCurrencies(periods), [periods]);

    const scaleNote = React.useMemo(() => ipoScaleNote(scales, currencies), [scales, currencies]);

    const qualityFlags = React.useMemo<VisibleQualityFlags>(() => {
        const flags: VisibleQualityFlags = { calculated: false, estimated: false, unknown: false };

        for (const period of periods) {
            for (const fact of period.facts) {
                if (fact.quality === "calculated") flags.calculated = true;
                else if (fact.quality === "estimated") flags.estimated = true;
                else if (fact.quality === null) flags.unknown = true;
            }
        }

        return flags;
    }, [periods]);

    const mixedCurrencies = currencies.length > 1;

    return (
        <div className="flex min-w-0 flex-col gap-2">
            {(scaleNote || mixedCurrencies || qualityFlags.calculated || qualityFlags.estimated || qualityFlags.unknown) && (
                <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {scaleNote && <span data-testid="ipo-scale-note">{scaleNote}</span>}
                        {mixedCurrencies && (
                            <span data-testid="ipo-mixed-currency-note">
                                {`Mixed currencies (${currencies.join(", ")}) — see period currency`}
                            </span>
                        )}
                    </div>
                    <QualityLegend flags={qualityFlags} />
                </div>
            )}
            <div>
                <Table aria-label={label} containerClassName="rounded-lg border">
                    <TableHeader>
                        <TableRow>
                            <TableHead className="bg-background sticky left-0 z-10 min-w-48 align-bottom" scope="col">Line item</TableHead>
                            {periods.map((period) => {
                                const { derivedBadge, isInception } = ipoPeriodMetaLabels(period);

                                return (
                                    <TableHead className="min-w-36 py-2 text-right align-bottom whitespace-normal" key={ipoPeriodKey(period)} scope="col">
                                        {(derivedBadge || isInception) && (
                                            <div className="mb-1 flex flex-wrap justify-end gap-1">
                                                {derivedBadge && <Badge variant="secondary">{derivedBadge}</Badge>}
                                                {isInception && <Badge variant="outline">Inception</Badge>}
                                            </div>
                                        )}
                                        <div className="text-foreground font-semibold">
                                            {period.period_kind === "instant" ? `As of ${formatDay(period.period_end)}` : formatDay(period.period_end)}
                                        </div>
                                        <div className="font-normal">{periodSubline(period)}</div>
                                        <div className="font-normal">{period.currency ?? "Currency not stated"}</div>
                                    </TableHead>
                                );
                            })}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map(row => (
                            <TableRow
                                className={row.isTotal ? "border-t border-foreground/20 font-semibold" : "border-0"}
                                data-proved-total={row.isTotal ? "true" : undefined}
                                key={row.key}
                            >
                                <th
                                    className="bg-background sticky left-0 z-10 max-w-xs px-3 py-2 text-left align-top font-normal whitespace-normal break-words"
                                    scope="row"
                                    title={row.previousLabels.length > 0 ? `${row.concept} · Previously: ${row.previousLabels.join(", ")}` : row.concept}
                                >
                                    <span className={row.isTotal ? "font-semibold" : undefined}>{row.label}</span>
                                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">{`(${row.currency ?? row.unit})`}</span>
                                    {row.previousLabels.length > 0 && (
                                        <div className="text-xs font-normal text-muted-foreground">
                                            {`Previously: ${row.previousLabels.join(", ")}`}
                                        </div>
                                    )}
                                </th>
                                {periods.map((period, index) => {
                                    const fact = row.factByPeriod.get(index);

                                    if (!fact) {
                                        return (
                                            <TableCell className="text-right align-top tabular-nums text-muted-foreground" key={ipoPeriodKey(period)}>
                                                —
                                            </TableCell>
                                        );
                                    }

                                    const formatted = formatIpoDecimalValue(fact.value, ipoFactUnitKind(fact), scales, fact.unit_kind);

                                    const nativeWin = ipoNativeWindow(fact);

                                    const qualDesc = qualityDescription(fact.quality);

                                    const ariaLabel = [
                                        row.label,
                                        formatDay(period.period_end),
                                        formatted.text,
                                        fact.currency ?? fact.unit,
                                        qualDesc,
                                        "Inspect proof",
                                    ].filter(Boolean).join(", ");

                                    return (
                                        <TableCell className="text-right align-top tabular-nums" key={ipoPeriodKey(period)}>
                                            <button
                                                aria-label={ariaLabel}
                                                className="hover:bg-muted/60 focus-visible:outline-ring inline-flex max-w-full flex-col items-end rounded px-1 py-0.5 text-right transition-colors focus-visible:outline-2"
                                                onClick={event => onSelectCell({ fact, formatted, period, trigger: event.currentTarget })}
                                                title={`Exact value: ${formatted.exactText} ${fact.currency ?? fact.unit}${qualDesc ? ` · ${qualDesc}` : ""}`}
                                                type="button"
                                            >
                                                <span>
                                                    {formatted.text}
                                                    <QualityCellMarker quality={fact.quality} />
                                                </span>
                                                {qualDesc && <span className="sr-only">{qualDesc}</span>}
                                                {nativeWin !== null && <span className="text-xs text-muted-foreground">{nativeWin}</span>}
                                            </button>
                                        </TableCell>
                                    );
                                })}
                            </TableRow>
                        ))}
                    </TableBody>
                    <TableFooter className="bg-transparent">
                        <TableRow>
                            <TableHead className="bg-background sticky left-0 z-10 align-top" scope="row">Source filing</TableHead>
                            {periods.map(({ source, ...period }) => (
                                <TableCell className="text-right align-top" key={ipoPeriodKey({ ...period, source })}>
                                    <div>
                                        {source.form}
                                        {" · "}
                                        <FilingLink accession={source.accession} />
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                        {formatInstant(source.filed_at)}
                                        {" · "}
                                        {source.kind === "html"
                                            ? <Badge variant="outline">{SOURCE_LABELS.html}</Badge>
                                            : SOURCE_LABELS[source.kind]}
                                    </div>
                                    {period.contributing_accessions && period.contributing_accessions.length > 1 && (
                                        <div className="mt-0.5 text-xs text-muted-foreground">
                                            {`${period.contributing_accessions.length} offering filings`}
                                        </div>
                                    )}
                                </TableCell>
                            ))}
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        </div>
    );
}

export function IpoFinancialsResult({
    cik = null,
    data,
    statementFilter = "",
}: {
    cik?: null | string;
    data: V2IpoFinancials;
    statementFilter?: "" | V2IpoFinancialStatement;
}) {
    const { coverage, selector } = data.meta;

    const [selectedCell, setSelectedCell] = React.useState<null | SelectedCell>(null);

    const [filingTarget, setFilingTarget] = React.useState<FilingDocumentTarget | null>(null);

    // Clear stale cell selection whenever the response data changes (e.g. basis/filing/track switch).
    React.useEffect(() => {
        setSelectedCell(null);
    }, [data]);

    const closeCell = () => {
        const trigger = selectedCell?.trigger;

        setSelectedCell(null);

        trigger?.focus();
    };

    const openFiling = (accession: string, title: string, sourceCell?: V2FormulaSourceCell) => {
        setFilingTarget({
            accession,
            elementId: null,
            sourceCell: sourceCell ?? undefined,
            title,
        });
    };

    const visibleStatements = statementFilter
        ? STATEMENTS.filter(([kind]) => kind === statementFilter)
        : STATEMENTS;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <SecReadinessNotice
                coverage={coverage}
                titles={{
                    partial: coverage.reason === "registration_publication_failed"
                        ? "The SEC store could not process the registration statements."
                        : "Registration statements may be incomplete.",
                    pending: pendingTitle(coverage.reason),
                }}
            />

            <CoverageGaps gaps={data.coverage_gaps ?? []} />

            {selectedCell && (
                <CellProofDrawer
                    cik={cik}
                    onClose={closeCell}
                    onOpenFiling={openFiling}
                    selected={selectedCell}
                    withFormulaRequested={selector.with_formula}
                />
            )}

            {visibleStatements.map(([kind, label]) => {
                const periods = data.periods.filter(period => period.statement === kind && period.facts.length > 0);

                // The notice above already says why nothing is shown: no bare heading without a table or a line below it.
                if (periods.length === 0 && coverage.state !== "complete") return null;

                return (
                    <Section key={kind} title={label}>
                        {periods.length > 0
                            ? <StatementTable label={label} onSelectCell={setSelectedCell} periods={periods} />
                            : <p className="text-sm text-muted-foreground">No periods were reported for this statement.</p>}
                    </Section>
                );
            })}

            <UndatedPositions onOpenFiling={openFiling} periods={data.periods} />

            {filingTarget && <FilingDocumentDialog onClose={() => setFilingTarget(null)} target={filingTarget} />}
        </div>
    );
}

/** Why an offering has no statements: a wait, or a filing that was read but whose figures failed the checks. */
function pendingTitle(reason: V2IpoFinancials["meta"]["coverage"]["reason"]) {
    switch (reason) {
        case "awaiting_source":
            return "The filing is still waiting to be processed. Its statements follow after that.";
        case "statements_not_verified":
            return "The filing was read, but its statements could not be verified, so no figures are shown. Read them in the filing itself.";
        default:
            return "Registration statements are not ready yet.";
    }
}

type CutoffMode = "as_of" | "current" | "filing";

type ScopeChoice = "as_of" | "current" | "custom_filing" | (string & {});

const BASIS_OPTIONS = [
    { label: "As reported", title: "The values as the registration statement prints them", value: "as_reported" },
    { label: "Standardized", title: "The values mapped onto Invinite's standard line items", value: "standardized" },
] as const satisfies ReadonlyArray<SegmentedOption<V2IpoFinancialBasis>>;

const STATEMENT_OPTIONS: ReadonlyArray<DropdownSelectOption<"all" | V2IpoFinancialStatement>> = [
    { label: "All statements", value: "all" },
    ...STATEMENTS.map(([value, label]) => ({ label, value })),
];

const CONTROL_LABEL_CLASS = "text-muted-foreground text-xs font-medium";

function ControlField({ children, label }: { children: (id: string) => React.ReactNode; label: string }) {
    const id = React.useId();

    return (
        <div className="flex min-w-0 flex-col gap-1">
            <label className={CONTROL_LABEL_CLASS} htmlFor={id}>{label}</label>
            {children(id)}
        </div>
    );
}

function ToggleField({ checked, label, onChange, title }: { checked: boolean; label: string; onChange: (value: boolean) => void; title: string }) {
    const id = React.useId();

    return (
        <div className="flex h-8 items-center gap-2 max-sm:h-9" title={title}>
            <SwitchControl checked={checked} id={id} label={label} onChange={onChange} />
            <label className="cursor-pointer text-data select-none" htmlFor={id}>{label}</label>
        </div>
    );
}

function IpoFinancialsControls({
    asOf,
    basis,
    cutoffMode,
    filing,
    knownFilings,
    onAsOfChange,
    onBasisChange,
    onFilingChange,
    onReportedOnlyChange,
    onScopeChange,
    onStatementChange,
    onWithFormulaChange,
    reportedOnly,
    statement,
    withFormula,
}: {
    asOf: string;
    basis: V2IpoFinancialBasis;
    cutoffMode: CutoffMode;
    filing: string;
    knownFilings: ReadonlyArray<IpoFilingOption>;
    onAsOfChange: (value: string) => void;
    onBasisChange: (value: V2IpoFinancialBasis) => void;
    onFilingChange: (value: string) => void;
    onReportedOnlyChange: (value: boolean) => void;
    onScopeChange: (value: ScopeChoice) => void;
    onStatementChange: (value: "" | V2IpoFinancialStatement) => void;
    onWithFormulaChange: (value: boolean) => void;
    reportedOnly: boolean;
    statement: "" | V2IpoFinancialStatement;
    withFormula: boolean;
}) {
    const scope: ScopeChoice = cutoffMode === "current"
        ? "current"
        : cutoffMode === "as_of"
            ? "as_of"
            : knownFilings.some(item => item.accession === filing) ? filing : "custom_filing";

    const scopeGroups: ReadonlyArray<DropdownSelectGroup<ScopeChoice>> = [
        ...(knownFilings.length > 0
            ? [{
                    label: "Filings of this offering",
                    options: knownFilings.map(item => ({ detail: formatDay(item.filedAt), label: `${item.form} · ${item.accession}`, value: item.accession })),
                }]
            : []),
        {
            label: "Other cut-off",
            options: [
                { label: "Specific accession…", value: "custom_filing" },
                { label: "As of a date…", value: "as_of" },
            ],
        },
    ];

    return (
        <div
            aria-label="Offering statement controls"
            className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b pb-4"
            data-testid="ipo-financials-controls"
            role="region"
        >
            <div className="flex flex-col gap-1">
                <span className={CONTROL_LABEL_CLASS}>Basis</span>
                <SegmentedButtons aria-label="Basis" onChange={onBasisChange} options={BASIS_OPTIONS} value={basis} />
            </div>

            <ControlField label="Statement">
                {id => (
                    <DropdownSelect
                        aria-label="Statement"
                        className="w-44"
                        id={id}
                        onValueChange={value => onStatementChange(value === "all" ? "" : value)}
                        options={STATEMENT_OPTIONS}
                        value={statement || "all"}
                    />
                )}
            </ControlField>

            <ControlField label="Filing scope">
                {id => (
                    <DropdownSelect
                        aria-label="Filing scope"
                        className="w-56"
                        groups={scopeGroups}
                        id={id}
                        onValueChange={onScopeChange}
                        options={[{ label: "Latest (whole offering)", value: "current" }]}
                        value={scope}
                    />
                )}
            </ControlField>

            {cutoffMode === "filing" && (
                <ControlField label="Accession">
                    {id => (
                        <Input
                            aria-label="Filing accession"
                            className="w-48 font-mono tabular-nums"
                            id={id}
                            onChange={event => onFilingChange(event.target.value.trim())}
                            placeholder="0001234567-26-000001"
                            value={filing}
                        />
                    )}
                </ControlField>
            )}

            {cutoffMode === "as_of" && (
                <ControlField label="As of">
                    {id => <DateInput aria-label="As-of date" className="w-40" id={id} onValueCommit={onAsOfChange} value={asOf} />}
                </ControlField>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
                <ToggleField
                    checked={reportedOnly}
                    label="Reported only"
                    onChange={onReportedOnlyChange}
                    title="Only values the filing states directly; excludes calculated, estimated and unknown values"
                />
                <ToggleField
                    checked={withFormula}
                    label="Formula proof"
                    onChange={onWithFormulaChange}
                    title="Ask the API for the calculation behind each derived value"
                />
            </div>
        </div>
    );
}

function StatementSkeleton() {
    return (
        <div aria-label="Loading registration statements" className="flex flex-col gap-2" role="status">
            <Skeleton className="h-5 w-40" />
            {Array.from({ length: 6 }, (_, index) => (
                <div className="flex gap-4" key={index}>
                    <Skeleton className="h-6 w-56" />
                    <Skeleton className="h-6 flex-1" />
                    <Skeleton className="h-6 flex-1" />
                </div>
            ))}
        </div>
    );
}

export function IpoFinancialsPanel({ ipo }: { ipo: V2Ipo }) {
    const unavailable = ipo.has_financials === false || ipo.ipo_id.startsWith("l-");

    const trackKey = ipo.sources.registration?.track_key ?? undefined;

    const issuerCik = ipo.company?.cik ?? ipo.sources.registration?.cik ?? null;

    const [basis, setBasis] = React.useState<V2IpoFinancialBasis>("as_reported");

    const [statement, setStatement] = React.useState<"" | V2IpoFinancialStatement>("");

    const [cutoffMode, setCutoffMode] = React.useState<CutoffMode>("current");

    const [filing, setFiling] = React.useState("");

    const [asOf, setAsOf] = React.useState("");

    const [reportedOnly, setReportedOnly] = React.useState(false);

    const [withFormula, setWithFormula] = React.useState(true);

    const [knownFilings, setKnownFilings] = React.useState<Array<IpoFilingOption>>([]);

    // Reset offering-scoped controls and observed filings whenever the offering or registration track changes.
    React.useEffect(() => {
        setBasis("as_reported");

        setStatement("");

        setCutoffMode("current");

        setFiling("");

        setAsOf("");

        setReportedOnly(false);

        setWithFormula(true);

        setKnownFilings([]);
    }, [ipo.ipo_id, trackKey]);

    const chooseScope = (value: ScopeChoice) => {
        if (value === "current") {
            setCutoffMode("current");

            setFiling("");

            setAsOf("");
        }
        else if (value === "as_of") {
            setCutoffMode("as_of");

            setFiling("");
        }
        else {
            setCutoffMode("filing");

            setAsOf("");

            if (value !== "custom_filing") setFiling(value);
        }
    };

    const validFiling = cutoffMode === "filing" && ACCESSION_PATTERN.test(filing) ? filing : undefined;

    const validAsOf = cutoffMode === "as_of" && DATE_PATTERN.test(asOf) ? asOf : undefined;

    const options = React.useMemo<V2IpoFinancialsOptions>(() => ({
        asOf: validAsOf,
        basis,
        filing: validFiling,
        reportedOnly,
        statement: statement || undefined,
        trackKey,
        withFormula,
    }), [basis, reportedOnly, statement, trackKey, validAsOf, validFiling, withFormula]);

    // An unfinished as-of / filing selection asks nothing: the current rows must not stand in for it (backend FU3914).
    const waitingForCutoffInput = (cutoffMode === "filing" && !validFiling) || (cutoffMode === "as_of" && !validAsOf);

    const { data, error, isPending } = useIpoFinancials(unavailable || waitingForCutoffInput ? "" : ipo.ipo_id, options);

    React.useEffect(() => {
        if (!data) return;

        const observed = ipoFilingOptions(data.periods);

        if (observed.length === 0) return;

        setKnownFilings((prev) => {
            const byAccession = new Map(prev.map(item => [item.accession, item]));

            for (const item of observed) byAccession.set(item.accession, item);

            return Array.from(byAccession.values()).sort((a, b) => b.filedAt.localeCompare(a.filedAt));
        });
    }, [data]);

    if (unavailable) return <Notice title="No structured registration statements for this offering." />;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <IpoFinancialsControls
                asOf={asOf}
                basis={basis}
                cutoffMode={cutoffMode}
                filing={filing}
                knownFilings={knownFilings}
                onAsOfChange={setAsOf}
                onBasisChange={setBasis}
                onFilingChange={setFiling}
                onReportedOnlyChange={setReportedOnly}
                onScopeChange={chooseScope}
                onStatementChange={setStatement}
                onWithFormulaChange={setWithFormula}
                reportedOnly={reportedOnly}
                statement={statement}
                withFormula={withFormula}
            />

            {waitingForCutoffInput && (
                <Notice title={cutoffMode === "filing" ? "Enter a filing accession" : "Pick an as-of date"}>
                    {cutoffMode === "filing"
                        ? "Enter a valid SEC accession (0000000000-00-000000) or choose an observed filing to compare."
                        : "Select a valid as-of date (YYYY-MM-DD) to view historical offering statements."}
                </Notice>
            )}

            {waitingForCutoffInput
                ? null
                : error
                    ? <SecReadinessNotice error={error} operationId="getIpoFinancials" title="Failed to load registration statements" />
                    : isPending || data === null
                        ? <StatementSkeleton />
                        : <IpoFinancialsResult cik={issuerCik} data={data} statementFilter={statement} />}
        </div>
    );
}
