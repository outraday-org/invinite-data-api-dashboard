import { Link } from "@tanstack/react-router";
import * as React from "react";

import type { VisibleQualityFlags } from "@/components/financials-presentation/formula-breakdown";
import type { FilingDocumentTarget } from "@/components/sec/filing-document-dialog";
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
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useIpoFinancials } from "@/lib/api/queries";
import { buildProofModel } from "@/lib/financials/formula-terms";
import { formatInstant } from "@/lib/format";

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
        return `As of ${window.period_end}${window.balance_basis ? ` (${BALANCE_BASIS_LABELS[window.balance_basis]})` : ""}`;

    return [
        window.period_start === null ? `Ending ${window.period_end} (start not stated)` : `${window.period_start} – ${window.period_end}`,
        window.duration_months == null ? null : `${window.duration_months} months`,
    ].filter(Boolean).join(" · ");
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
            className="bg-muted/20 flex min-w-0 flex-col gap-3 rounded-lg border p-4"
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
                <button
                    className="border-input bg-background hover:bg-muted focus-visible:outline-ring rounded-md border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2"
                    onClick={onClose}
                    ref={closeRef}
                    type="button"
                >
                    Close proof
                </button>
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
                        ? "Enable \"Include formula proof\" above to inspect the full calculation operands for this derived value."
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
            <div className="overflow-x-auto">
                <Table aria-label={label}>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="min-w-44" scope="col">As filed</TableHead>
                            {periods.map((period) => {
                                const { derivedBadge, isInception } = ipoPeriodMetaLabels(period);

                                return (
                                    <TableHead className="min-w-32 text-right align-top" key={ipoPeriodKey(period)} scope="col">
                                        <div>{period.period_kind === "instant" ? `As of ${period.period_end}` : period.period_end}</div>
                                        {period.balance_basis && (
                                            <div className="font-normal text-muted-foreground">{BALANCE_BASIS_LABELS[period.balance_basis]}</div>
                                        )}
                                        {derivedBadge && (
                                            <div className="mt-0.5 flex justify-end">
                                                <Badge variant="secondary">{derivedBadge}</Badge>
                                            </div>
                                        )}
                                        {isInception && (
                                            <div className="mt-0.5 flex justify-end">
                                                <Badge variant="outline">Inception</Badge>
                                            </div>
                                        )}
                                        {period.period_kind === "duration" && (
                                            <>
                                                <div className="font-normal text-muted-foreground">
                                                    {period.period_start === null ? "Start not stated" : `From ${period.period_start}`}
                                                </div>
                                                {period.duration_months !== null && (
                                                    <div className="font-normal text-muted-foreground">
                                                        {`${period.duration_months} ${period.duration_months === 1 ? "month" : "months"}`}
                                                    </div>
                                                )}
                                            </>
                                        )}
                                        <div className="font-normal text-muted-foreground">{period.currency ?? "Reporting currency not stated"}</div>
                                    </TableHead>
                                );
                            })}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map(row => (
                            <TableRow
                                className={row.isTotal ? "border-t font-semibold" : undefined}
                                data-proved-total={row.isTotal ? "true" : undefined}
                                key={row.key}
                            >
                                <th
                                    className="max-w-xs p-2 text-left align-top font-medium whitespace-normal break-words"
                                    scope="row"
                                    title={row.previousLabels.length > 0 ? `${row.concept} · Previously: ${row.previousLabels.join(", ")}` : row.concept}
                                >
                                    <span className={row.isTotal ? "font-semibold" : undefined}>{row.label}</span>
                                    <span className="ml-1 font-normal text-muted-foreground">
                                        (
                                        {row.currency ?? row.unit}
                                        )
                                    </span>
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
                                        period.period_end,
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
                    <TableFooter>
                        <TableRow>
                            <TableHead scope="row">Filing source</TableHead>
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
                    pending: "Registration statements are not ready yet.",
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

                return (
                    <Section key={kind} title={label}>
                        {periods.length > 0
                            ? <StatementTable label={label} onSelectCell={setSelectedCell} periods={periods} />
                            : coverage.state === "complete" && <p className="text-sm text-muted-foreground">No periods were reported for this statement.</p>}
                    </Section>
                );
            })}

            <UndatedPositions onOpenFiling={openFiling} periods={data.periods} />

            {filingTarget && <FilingDocumentDialog onClose={() => setFilingTarget(null)} target={filingTarget} />}
        </div>
    );
}

type CutoffMode = "as_of" | "current" | "filing";

function IpoFinancialsControls({
    asOf,
    basis,
    cutoffMode,
    filing,
    knownFilings,
    onAsOfChange,
    onBasisChange,
    onCutoffModeChange,
    onFilingChange,
    onReportedOnlyChange,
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
    onCutoffModeChange: (value: CutoffMode) => void;
    onFilingChange: (value: string) => void;
    onReportedOnlyChange: (value: boolean) => void;
    onStatementChange: (value: "" | V2IpoFinancialStatement) => void;
    onWithFormulaChange: (value: boolean) => void;
    reportedOnly: boolean;
    statement: "" | V2IpoFinancialStatement;
    withFormula: boolean;
}) {
    return (
        <div
            aria-label="Offering statement controls"
            className="bg-muted/20 flex flex-wrap items-end gap-3 rounded-lg border p-3 text-xs"
            data-testid="ipo-financials-controls"
            role="region"
        >
            <div className="flex flex-col gap-1">
                <span className="text-muted-foreground font-medium">Basis</span>
                <div className="inline-flex rounded-md border" role="group">
                    <button
                        aria-pressed={basis === "as_reported"}
                        className={`px-2.5 py-1 text-xs font-medium transition-colors ${basis === "as_reported" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                        onClick={() => onBasisChange("as_reported")}
                        type="button"
                    >
                        As-Reported
                    </button>
                    <button
                        aria-pressed={basis === "standardized"}
                        className={`border-l px-2.5 py-1 text-xs font-medium transition-colors ${basis === "standardized" ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                        onClick={() => onBasisChange("standardized")}
                        type="button"
                    >
                        Standardized
                    </button>
                </div>
            </div>

            <label className="flex flex-col gap-1">
                <span className="text-muted-foreground font-medium">Statement</span>
                <select
                    aria-label="Statement"
                    className="bg-background h-7 rounded-md border px-2 text-xs"
                    onChange={event => onStatementChange(event.target.value as "" | V2IpoFinancialStatement)}
                    value={statement}
                >
                    <option value="">All statements</option>
                    <option value="income">Income statement</option>
                    <option value="balance">Balance sheet</option>
                    <option value="cash_flow">Cash flow statement</option>
                </select>
            </label>

            <label className="flex flex-col gap-1">
                <span className="text-muted-foreground font-medium">Filing scope</span>
                <select
                    aria-label="Filing scope"
                    className="bg-background h-7 rounded-md border px-2 text-xs"
                    onChange={(event) => {
                        const val = event.target.value;

                        if (val === "current") {
                            onCutoffModeChange("current");

                            onFilingChange("");

                            onAsOfChange("");
                        }
                        else if (val === "as_of") {
                            onCutoffModeChange("as_of");

                            onFilingChange("");
                        }
                        else if (val === "custom_filing") {
                            onCutoffModeChange("filing");

                            onAsOfChange("");
                        }
                        else {
                            onCutoffModeChange("filing");

                            onAsOfChange("");

                            onFilingChange(val);
                        }
                    }}
                    value={
                        cutoffMode === "current"
                            ? "current"
                            : cutoffMode === "as_of"
                                ? "as_of"
                                : knownFilings.some(item => item.accession === filing)
                                    ? filing
                                    : "custom_filing"
                    }
                >
                    <option value="current">Current offering</option>
                    {knownFilings.map(item => (
                        <option key={item.accession} value={item.accession}>
                            {`${item.form} · ${item.accession}`}
                        </option>
                    ))}
                    <option value="custom_filing">Specific filing accession…</option>
                    <option value="as_of">As-of date…</option>
                </select>
            </label>

            {cutoffMode === "filing" && (
                <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground font-medium">Accession</span>
                    <input
                        aria-label="Filing accession"
                        className="bg-background h-7 w-44 rounded-md border px-2 text-xs tabular-nums"
                        onChange={event => onFilingChange(event.target.value.trim())}
                        placeholder="0001234567-26-000001"
                        type="text"
                        value={filing}
                    />
                </label>
            )}

            {cutoffMode === "as_of" && (
                <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground font-medium">As-of date</span>
                    <input
                        aria-label="As-of date"
                        className="bg-background h-7 rounded-md border px-2 text-xs tabular-nums"
                        onChange={event => onAsOfChange(event.target.value)}
                        type="date"
                        value={asOf}
                    />
                </label>
            )}

            <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 select-none">
                <input
                    checked={reportedOnly}
                    onChange={event => onReportedOnlyChange(event.target.checked)}
                    type="checkbox"
                />
                <span>Reported only</span>
            </label>

            <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 select-none">
                <input
                    checked={withFormula}
                    onChange={event => onWithFormulaChange(event.target.checked)}
                    type="checkbox"
                />
                <span>Include formula proof</span>
            </label>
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
                onCutoffModeChange={setCutoffMode}
                onFilingChange={setFiling}
                onReportedOnlyChange={setReportedOnly}
                onStatementChange={setStatement}
                onWithFormulaChange={setWithFormula}
                reportedOnly={reportedOnly}
                statement={statement}
                withFormula={withFormula}
            />

            {waitingForCutoffInput && (
                <p className="text-muted-foreground text-xs" role="status">
                    {cutoffMode === "filing"
                        ? "Enter a valid SEC accession (0000000000-00-000000) or choose an observed filing to compare."
                        : "Select a valid as-of date (YYYY-MM-DD) to view historical offering statements."}
                </p>
            )}

            {waitingForCutoffInput
                ? null
                : error
                    ? <SecReadinessNotice error={error} operationId="getIpoFinancials" title="Failed to load registration statements" />
                    : isPending || data === null
                        ? <p role="status">Loading registration statements…</p>
                        : <IpoFinancialsResult cik={issuerCik} data={data} statementFilter={statement} />}
        </div>
    );
}
