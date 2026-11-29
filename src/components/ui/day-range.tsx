import { DateInput } from "./date-input";

/** One end of a `DayRange` changed: the new day, or undefined when cleared. */
export type DayRangePatch = { from: string | undefined } | { to: string | undefined };

/**
 * THE from / to day-input pair of a filter row: two 150 px date inputs named by `labels` (their accessible names), the
 * `separator` between them ("to"; the holidays page says "and"), an optional muted `lead` ("Filed", "Ex-date",
 * "Between"). `onChange` gets the changed end only on blur, a cleared input as undefined. The pieces are ONE wrapping row
 * (`data-slot="day-range"`): "[from] to [to]" side by side whenever the field has the room (≈ 330 px: a `FilterField
 * span={2}` from 640 px, the full-width field below it), the second input wrapping under the first only when it has
 * not. `titled` repeats each label as the input's tooltip (insider trades: two ranges side by side).
 */
export function DayRange({
    from,
    labels,
    lead,
    onChange,
    separator = "to",
    separatorClassName = "text-muted-foreground",
    titled = false,
    to,
}: {
    from: string | undefined;
    labels: { from: string; to: string };
    lead?: string;
    onChange: (patch: DayRangePatch) => void;
    separator?: string;
    /** The calendar and news rows set the separator in `text-xs` (their own size), as before. */
    separatorClassName?: string;
    titled?: boolean;
    to: string | undefined;
}) {
    return (
        <span className="flex flex-wrap items-center gap-2" data-slot="day-range">
            {lead !== undefined && <span className="text-muted-foreground">{lead}</span>}
            <DateInput
                aria-label={labels.from}
                className="w-[150px]"
                onValueCommit={value => onChange({ from: value || undefined })}
                title={titled ? labels.from : undefined}
                value={from ?? ""}
            />
            <span className={separatorClassName}>{separator}</span>
            <DateInput
                aria-label={labels.to}
                className="w-[150px]"
                onValueCommit={value => onChange({ to: value || undefined })}
                title={titled ? labels.to : undefined}
                value={to ?? ""}
            />
        </span>
    );
}
