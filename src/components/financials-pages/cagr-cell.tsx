import { Popover } from "@base-ui/react/popover";
import * as React from "react";

import type { V2CagrCalculation, V2FactQuality } from "@/lib/api/types";

import { QualityBadge, QualityCellMarker, qualityDescription, reasonCodeText } from "@/components/financials-presentation/formula-breakdown";
import { formatFractionPercentCompact } from "@/lib/utils";

/** Display vocabulary only. Outcomes and endpoint selection remain entirely server-owned. */
export function cagrExplanation(calculation: undefined | V2CagrCalculation): { label: string; reason: string } {
    if (!calculation) return { label: "Not evaluated", reason: "This calculation has no evaluated explanation yet." };

    switch (calculation.status) {
        case "computed": return { label: "Computed", reason: "Classical CAGR calculated from the stated positive endpoints." };
        case "history_break": return { label: "N/M", reason: "The periods cross a company-history boundary and cannot be joined for CAGR." };
        case "invalid_input": return { label: "Unavailable", reason: `The ${calculation.invalid.join(" and ")} endpoint input is invalid or its recorded unit is incompatible.` };
        case "missing_input": return { label: "Data missing", reason: `The ${calculation.missing.join(" and ")} endpoint data is missing.` };
        case "negative_endpoints": return { label: "N/M", reason: "Both endpoints are negative. Classical CAGR requires both endpoints to be strictly positive." };
        case "not_evaluated": return { label: "Not evaluated", reason: "This calculation has no current evaluated explanation yet." };
        case "numeric_error": return { label: "Unavailable", reason: "A finite CAGR result could not be calculated from these inputs." };
        case "sign_change": return { label: calculation.direction === "negative_to_positive" ? "− → +" : "+ → −", reason: calculation.direction === "negative_to_positive" ? "The endpoints change from negative to positive; classical CAGR requires positive endpoints." : "The endpoints change from positive to negative; classical CAGR requires positive endpoints." };
        case "zero_endpoint": return { label: "N/M", reason: "An endpoint is zero. Classical CAGR requires both endpoints to be strictly positive." };
    }
}

function qualityReasonSummary(quality: undefined | V2FactQuality, reasonCodes: ReadonlyArray<string> | undefined): null | string {
    const parts: Array<string> = [];

    if (quality !== undefined) {
        const desc = qualityDescription(quality);

        if (desc) parts.push(desc);
    }

    if (reasonCodes && reasonCodes.length > 0) parts.push(...reasonCodes.map(reasonCodeText));

    return parts.length > 0 ? parts.join(". ") : null;
}

export function CagrCell({ calculation, horizon, metric, period, quality, reasonCodes, value }: {
    calculation?: V2CagrCalculation;
    horizon: number;
    metric: string;
    period: string;
    quality?: V2FactQuality;
    reasonCodes?: ReadonlyArray<string>;
    value: number | undefined;
}) {
    const noteId = React.useId();

    const qualitySummary = value !== undefined ? qualityReasonSummary(quality, reasonCodes) : null;

    if (!calculation || calculation.status === "not_evaluated") {
        // Nothing evaluated: render as a plain number or dash, preserving any explicit quality indicator (`◇`, `≈`, `?`).
        if (value === undefined) {
            return <span aria-label={`${metric}, ${period}, ${horizon}-year CAGR: not available`} className="text-muted-foreground">—</span>;
        }

        const hasExplicitQuality = quality !== undefined;

        return (
            <span
                aria-describedby={qualitySummary ? noteId : undefined}
                className="inline-flex items-baseline tabular-nums"
                title={qualitySummary ?? undefined}
            >
                <span>{formatFractionPercentCompact(value)}</span>
                {hasExplicitQuality ? <QualityCellMarker quality={quality} /> : null}
                {qualitySummary ? <span className="sr-only" id={noteId}>{` (${qualitySummary})`}</span> : null}
            </span>
        );
    }

    const explanation = cagrExplanation(calculation);

    const text = value === undefined ? explanation.label : formatFractionPercentCompact(value);

    const endpoints = [
        { endpoint: calculation.start, name: "Start" },
        { endpoint: calculation.end, name: "End" },
    ];

    const showMarker = value !== undefined && quality !== undefined;

    const triggerLabel = qualitySummary
        ? `${metric}, ${period}, ${horizon}-year CAGR: ${text} (${qualitySummary}). Show calculation explanation`
        : `${metric}, ${period}, ${horizon}-year CAGR: ${text}. Show calculation explanation`;

    return (
        <Popover.Root>
            <Popover.Trigger
                aria-label={triggerLabel}
                className="text-foreground inline-flex cursor-pointer items-baseline rounded underline decoration-dotted underline-offset-4 tabular-nums focus-visible:outline-2"
                onClick={event => event.stopPropagation()}
                onKeyDown={event => event.stopPropagation()}
                type="button"
            >
                <span>{text}</span>
                {showMarker ? <QualityCellMarker quality={quality} /> : null}
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Positioner className="z-50" sideOffset={6}>
                    <Popover.Popup className="bg-popover text-popover-foreground w-80 max-w-[calc(100vw-2rem)] rounded-md border p-4 text-sm shadow-md" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Popover.Title className="font-medium">
                                {horizon}
                                -year CAGR ·
                                {" "}
                                {period}
                            </Popover.Title>
                            {quality !== undefined ? <QualityBadge quality={quality} /> : null}
                        </div>
                        <Popover.Description className="mt-2">{explanation.reason}</Popover.Description>
                        {reasonCodes && reasonCodes.length > 0 && (
                            <div className="mt-2.5 rounded border border-amber-500/40 bg-amber-500/5 px-2.5 py-2 text-xs" data-testid="cagr-quality-reasons">
                                <p className="font-medium">Quality &amp; evidence notes</p>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                    {reasonCodes.map(code => (
                                        <li key={code}>
                                            <span>{reasonCodeText(code)}</span>
                                            {" "}
                                            <code className="text-muted-foreground text-[11px]">{code}</code>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        <dl className="mt-3 space-y-2 text-xs">
                            {endpoints.map(({ endpoint, name }) => (
                                <div key={name}>
                                    <dt className="font-medium">
                                        {name}
                                        {" "}
                                        · FY
                                        {endpoint.fiscal_year}
                                        {" "}
                                        Q
                                        {endpoint.fiscal_quarter}
                                    </dt>
                                    <dd>
                                        {endpoint.value === null ? "Value unavailable" : endpoint.value.toLocaleString("en-US", { maximumSignificantDigits: 15 })}
                                        {endpoint.unit ? ` ${endpoint.unit}` : " · unit unknown"}
                                    </dd>
                                    {endpoint.fact_id && (
                                        <dd className="text-muted-foreground break-all">
                                            {`Fact ${endpoint.fact_id}`}
                                        </dd>
                                    )}
                                </div>
                            ))}
                        </dl>
                        {explanation.label === "N/M" && (
                            <p className="text-muted-foreground mt-3 text-xs">N/M means CAGR is not meaningful for these inputs. The explanation above gives the reason. It differs from missing input data.</p>
                        )}
                        <Popover.Close className="mt-3 rounded border px-2 py-1 text-xs" type="button">Close</Popover.Close>
                    </Popover.Popup>
                </Popover.Positioner>
            </Popover.Portal>
        </Popover.Root>
    );
}
