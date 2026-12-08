import * as React from "react";

import type { AlertPersonField, AlertPersonOption } from "@/lib/alerts/alert-person-options";

import { Badge } from "@/components/ui/badge";
import { DropdownMultiSelect } from "@/components/ui/dropdown-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
    bareCik,
    formattedCik,
    INSIDER_TRADES_CAP,
    MANAGERS_CAP,
    storedCiksOf,
} from "@/lib/alerts/alert-person-options";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { useAlertPersonOptions } from "@/lib/api/queries";

const WORDS: Record<AlertPersonField, {
    capped: string;
    empty: string;
    label: string;
    noIssuer: string;
    placeholder: string;
}> = {
    managers: {
        capped: `Showing the managers of the ${MANAGERS_CAP.toLocaleString("en-US")} largest 13F positions.`,
        empty: "No fund managers found",
        label: "Fund managers",
        noIssuer: "Pick a company first to choose its fund managers",
        placeholder: "Choose fund managers",
    },
    owners: {
        capped: `Showing insiders from the newest ${INSIDER_TRADES_CAP} trades.`,
        empty: "No reporting owners found",
        label: "Insiders",
        noIssuer: "Pick a company first to choose its insiders",
        placeholder: "Choose insiders",
    },
};

const optionLabel = (person: AlertPersonOption) =>
    person.detail ? `${person.name} · ${person.detail}` : person.name;

/**
 * `insider_trade.owners` / `holder_change.managers` (invinite alert-surface-parity Task 4): the selected issuers'
 * reporting owners / 13F managers picked by name, their CIKs stored in the field's text (`, `-joined, as `alert-form.ts`
 * reads a list). Issuer-scoped only: with no issuer it asks for one, and no control takes typed CIK text. A stored CIK the
 * issuers do not explain keeps its chip (the formatted CIK) and can be removed.
 */
export function AlertPersonPicker({
    describedBy,
    field,
    id,
    invalid,
    issuers,
    maxItems,
    onChange,
    required,
    value,
}: {
    describedBy?: string;
    field: AlertPersonField;
    id: string;
    invalid?: boolean;
    issuers: ReadonlyArray<string>;
    maxItems?: number;
    onChange: (text: string) => void;
    required?: boolean;
    value: string;
}) {
    const words = WORDS[field];

    const [open, setOpen] = React.useState(false);

    const query = useAlertPersonOptions({ enabled: open, field, issuers });

    const people = query.data?.people ?? [];

    const named = new Map(people.map(person => [person.cik, person]));

    const stored = storedCiksOf(value);

    const storedKeys = stored.map(bareCik);

    const nameOf = (cik: string) => {
        const person = named.get(bareCik(cik));

        return person ? person.name : formattedCik(cik);
    };

    // A stored CIK no loaded row names stays choosable (to be removed) under its formatted CIK.
    const options = [
        ...people.map(person => ({ label: optionLabel(person), value: person.cik })),
        ...storedKeys
            .filter(cik => !named.has(cik))
            .map(cik => ({ label: formattedCik(cik), value: cik })),
    ];

    const write = (next: ReadonlyArray<string>) =>
        onChange([...new Set(next.map(bareCik))].join(", "));

    const full = maxItems !== undefined && storedKeys.length >= maxItems;

    const chips = stored.length > 0 && (
        <ul aria-label={`Chosen ${words.label.toLowerCase()}`} className="flex flex-wrap items-center gap-1">
            {stored.map(cik => (
                <li key={cik}>
                    <Badge className="gap-1" variant="outline">
                        <span>{nameOf(cik)}</span>
                        <button
                            aria-label={`Remove ${nameOf(cik)}`}
                            className="ml-1"
                            onClick={() => write(stored.filter(item => item !== cik))}
                            type="button"
                        >
                            ×
                        </button>
                    </Badge>
                </li>
            ))}
        </ul>
    );

    if (issuers.length === 0)
        return (
            <div className="flex flex-col gap-2" data-testid={`person-picker-${field}`}>
                <p className="text-muted-foreground text-sm" id={id}>{words.noIssuer}</p>
                {chips}
            </div>
        );

    const operation = field === "owners" ? OPERATIONS.listInsiderTrades : OPERATIONS.listHolders;

    return (
        <div className="flex flex-col gap-2" data-testid={`person-picker-${field}`}>
            <DropdownMultiSelect
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label={words.label}
                aria-required={required}
                className="w-fit max-w-full self-start"
                id={id}
                onOpenChange={setOpen}
                onValueChange={(next) => {
                    if (maxItems !== undefined && next.length > maxItems && next.length > storedKeys.length) return;

                    write(next);
                }}
                options={options.filter(option => !full || storedKeys.includes(option.value))}
                placeholder={words.placeholder}
                searchable
                value={storedKeys}
            >
                {open && (query.isLoading
                    ? (
                            <div aria-label={`Loading ${words.label.toLowerCase()}`} className="flex flex-col gap-1.5 p-2" role="status">
                                {[0, 1, 2].map(row => <Skeleton className="h-5 w-56 max-w-full" key={row} />)}
                            </div>
                        )
                    : query.error
                        ? (
                                <p className="text-destructive px-2 py-1 text-sm" role="alert">{query.error.message}</p>
                            )
                        : query.data && people.length === 0
                            ? (
                                    <p className="text-muted-foreground px-2 py-1 text-sm">{words.empty}</p>
                                )
                            : null)}
            </DropdownMultiSelect>
            <p className="text-muted-foreground text-xs">
                Opening the picker can use
                {operation.credits}
                {" "}
                credits per issuer.
            </p>
            {chips}
            {query.data?.capped && people.length > 0 && (
                <p className="text-muted-foreground text-xs">{words.capped}</p>
            )}
        </div>
    );
}
