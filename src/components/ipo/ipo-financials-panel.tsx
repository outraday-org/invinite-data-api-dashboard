import { Link } from "@tanstack/react-router";

import type { V2Ipo, V2IpoFinancialPeriod, V2IpoFinancials } from "@/lib/api/types";

import { SecReadinessNotice } from "@/components/sec/sec-readiness-notice";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/notice";
import { Section } from "@/components/ui/section";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useIpoFinancials } from "@/lib/api/queries";
import { formatInstant } from "@/lib/format";

const STATEMENTS = [
    ["income", "Income statement"],
    ["balance", "Balance sheet"],
    ["cash_flow", "Cash flow statement"],
] as const satisfies ReadonlyArray<readonly [V2IpoFinancialPeriod["statement"], string]>;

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

type Fact = V2IpoFinancialPeriod["facts"][number];

type FactRow = {
    concept: string;
    factByPeriod: Map<number, Fact>;
    label: string;
    unit: string;
};

const factKey = (fact: Fact) => JSON.stringify([fact.concept, fact.label, fact.unit]);

const nativeWindow = (fact: Fact) => {
    if (fact.native_end === null) return null;

    return fact.native_start === null ? `As of ${fact.native_end}` : `${fact.native_start} – ${fact.native_end}`;
};

/** Align exact concept, printed label and unit; repeated lines are never guessed to be the same line across filings. */
function factRows(periods: ReadonlyArray<V2IpoFinancialPeriod>) {
    const ambiguous = new Set<string>();

    for (const period of periods) {
        const seen = new Set<string>();

        for (const fact of period.facts) {
            const key = factKey(fact);

            if (seen.has(key)) ambiguous.add(key);

            seen.add(key);
        }
    }

    const result = new Map<string, FactRow>();

    for (const [column, period] of periods.entries()) {
        for (const [index, fact] of period.facts.entries()) {
            const identity = factKey(fact);

            const key = ambiguous.has(identity) ? JSON.stringify([identity, column, index]) : identity;

            const row = result.get(key) ?? {
                concept: fact.concept,
                factByPeriod: new Map<number, Fact>(),
                label: fact.label ?? fact.concept,
                unit: fact.unit,
            };

            row.factByPeriod.set(column, fact);

            result.set(key, row);
        }
    }

    return Array.from(result.entries());
}

const periodKey = (period: V2IpoFinancialPeriod) =>
    JSON.stringify([
        period.source.accession,
        period.statement,
        period.period_kind,
        period.period_end,
        period.period_start,
        period.period_kind === "duration" && period.period_start === null ? period.duration_months : null,
        period.balance_basis ?? null,
    ]);

function StatementTable({ label, periods }: { label: string; periods: ReadonlyArray<V2IpoFinancialPeriod> }) {
    return (
        <Table aria-label={label}>
            <TableHeader>
                <TableRow>
                    <TableHead scope="col">As filed</TableHead>
                    {periods.map(period => (
                        <TableHead className="text-right align-top" key={periodKey(period)} scope="col">
                            <div>{period.period_kind === "instant" ? `As of ${period.period_end}` : period.period_end}</div>
                            {period.balance_basis && <div className="font-normal text-muted-foreground">{BALANCE_BASIS_LABELS[period.balance_basis]}</div>}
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
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody>
                {factRows(periods).map(([key, row]) => (
                    <TableRow key={key}>
                        <th className="p-2 text-left font-medium" scope="row" title={row.concept}>
                            {row.label}
                            <span className="ml-1 text-muted-foreground">
                                (
                                {row.unit}
                                )
                            </span>
                        </th>
                        {periods.map((period, index) => {
                            const fact = row.factByPeriod.get(index);

                            const window = fact ? nativeWindow(fact) : null;

                            return (
                                <TableCell className="text-right tabular-nums" key={periodKey(period)}>
                                    {fact?.value ?? "—"}
                                    {window !== null && <div className="text-xs text-muted-foreground">{window}</div>}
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
                        <TableCell className="text-right align-top" key={periodKey({ ...period, source })}>
                            <div>
                                {source.form}
                                {" · "}
                                <Link className="underline underline-offset-4" params={{ accession: source.accession }} to="/filings/$accession">
                                    {source.accession}
                                </Link>
                            </div>
                            <div className="text-xs text-muted-foreground">
                                {formatInstant(source.filed_at)}
                                {" "}
                                ·
                                {" "}
                                {source.kind === "html"
                                    ? <Badge variant="outline">{SOURCE_LABELS.html}</Badge>
                                    : SOURCE_LABELS[source.kind]}
                            </div>
                        </TableCell>
                    ))}
                </TableRow>
            </TableFooter>
        </Table>
    );
}

function FilingLink({ accession }: { accession: string }) {
    return <Link className="underline underline-offset-4" params={{ accession }} to="/filings/$accession">{accession}</Link>;
}

function windowText(window: NonNullable<Gap["window"]>) {
    if (window.period_kind === "instant")
        return `As of ${window.period_end}${window.balance_basis ? ` (${BALANCE_BASIS_LABELS[window.balance_basis]})` : ""}`;

    return [window.period_start === null ? `Ending ${window.period_end} (start not stated)` : `${window.period_start} – ${window.period_end}`,
        window.duration_months == null ? null : `${window.duration_months} months`].filter(Boolean).join(" · ");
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

function UndatedPositions({ periods }: { periods: ReadonlyArray<V2IpoFinancialPeriod> }) {
    const positions = periods.flatMap(period => (period.undated_positions ?? []).map(cell => ({ cell, period })));

    if (positions.length === 0) return null;

    return (
        <Section title="Undated opening cash">
            <p className="text-sm text-muted-foreground">Observed in the filing, but not included in dated statement facts or totals.</p>
            <ul className="mt-2 flex flex-col gap-2 text-sm">
                {positions.map(({ cell, period }) => (
                    <li key={JSON.stringify([periodKey(period), cell.order])}>
                        <span className="font-medium tabular-nums">{`${cell.label ?? cell.concept}: ${cell.value} ${cell.unit}`}</span>
                        {" · Opening date not stated · "}
                        <FilingLink accession={cell.citation.accession} />
                        {` · Printed position ${cell.citation.order} · Cash-flow window ${windowText(period)}`}
                    </li>
                ))}
            </ul>
        </Section>
    );
}

export function IpoFinancialsResult({ data }: { data: V2IpoFinancials }) {
    const { coverage } = data.meta;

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
            {STATEMENTS.map(([kind, label]) => {
                const periods = data.periods.filter(period => period.statement === kind && period.facts.length > 0);

                return (
                    <Section key={kind} title={label}>
                        {periods.length > 0
                            ? <StatementTable label={label} periods={periods} />
                            : coverage.state === "complete" && <p className="text-sm text-muted-foreground">No periods were reported for this statement.</p>}
                    </Section>
                );
            })}
            <UndatedPositions periods={data.periods} />
        </div>
    );
}

export function IpoFinancialsPanel({ ipo }: { ipo: V2Ipo }) {
    const unavailable = ipo.has_financials === false || ipo.ipo_id.startsWith("l-");

    const { data, error, isPending } = useIpoFinancials(unavailable ? "" : ipo.ipo_id);

    if (unavailable) return <Notice title="No structured registration statements for this offering." />;

    if (error) return <SecReadinessNotice error={error} operationId="getIpoFinancials" title="Failed to load registration statements" />;

    if (isPending || data === null) return <p role="status">Loading registration statements…</p>;

    return <IpoFinancialsResult data={data} />;
}
