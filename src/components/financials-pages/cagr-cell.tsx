import { Popover } from "@base-ui/react/popover";

import type { V2CagrCalculation } from "@/lib/api/types";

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

export function CagrCell({ calculation, horizon, metric, period, value }: {
    calculation?: V2CagrCalculation;
    horizon: number;
    metric: string;
    period: string;
    value: number | undefined;
}) {
    if (!calculation || calculation.status === "not_evaluated") {
        // Nothing evaluated: render as before the calculation feature (plain number or dash), no disclosure.
        return value === undefined
            ? <span aria-label={`${metric}, ${period}, ${horizon}-year CAGR: not available`} className="text-muted-foreground">—</span>
            : <span className="tabular-nums">{formatFractionPercentCompact(value)}</span>;
    }

    const explanation = cagrExplanation(calculation);

    const text = value === undefined ? explanation.label : formatFractionPercentCompact(value);

    const endpoints = [
        { endpoint: calculation.start, name: "Start" },
        { endpoint: calculation.end, name: "End" },
    ];

    return (
        <Popover.Root>
            <Popover.Trigger
                aria-label={`${metric}, ${period}, ${horizon}-year CAGR: ${text}. Show calculation explanation`}
                className="tabular-nums text-foreground cursor-pointer rounded underline decoration-dotted underline-offset-4 focus-visible:outline-2"
                onClick={event => event.stopPropagation()}
                onKeyDown={event => event.stopPropagation()}
                type="button"
            >
                {text}
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Positioner className="z-50" sideOffset={6}>
                    <Popover.Popup className="bg-popover text-popover-foreground w-80 max-w-[calc(100vw-2rem)] rounded-md border p-4 text-sm shadow-md" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
                        <Popover.Title className="font-medium">
                            {horizon}
                            -year CAGR ·
                            {" "}
                            {period}
                        </Popover.Title>
                        <Popover.Description className="mt-2">{explanation.reason}</Popover.Description>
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
                                        <dd className="break-all text-muted-foreground">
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
