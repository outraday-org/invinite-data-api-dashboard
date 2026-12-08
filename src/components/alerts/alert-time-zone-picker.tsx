import { ChevronDownIcon } from "lucide-react";
import * as React from "react";

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DROPDOWN_SELECT_TRIGGER_CLASS } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { isValidAlertTimeZone } from "@/lib/alerts/effective-defaults";
import { cn } from "@/lib/utils";

const focusSearchInput = (input: HTMLInputElement | null) => {
    input?.focus();
};

/** Runtime IANA names are suggestions, not a stored-value enum; valid aliases retain their spelling. */
export function AlertTimeZonePicker({
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
    clearToDefault = false,
    effectiveDefault,
    id,
    onChange,
    required,
    value,
}: {
    "id": string;
    "value": string;
    "onChange": (value: string) => void;
    "required"?: boolean;
    "effectiveDefault"?: string;
    "clearToDefault"?: boolean;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
}) {
    const [open, setOpen] = React.useState(false);

    const [query, setQuery] = React.useState("");

    const displayed = value || effectiveDefault || "";

    const zones = open
        ? [
                ...new Set([
                    "UTC",
                    ...(displayed ? [displayed] : []),
                    ...(typeof Intl.supportedValuesOf === "function"
                        ? Intl.supportedValuesOf("timeZone")
                        : []),
                ]),
            ]
        : [];

    const normalized = query.trim().toLocaleLowerCase().replaceAll("_", " ");

    const matches = zones.filter(zone =>
        zone.toLocaleLowerCase().replaceAll("_", " ").includes(normalized),
    );

    const custom
        = query.trim()
            && isValidAlertTimeZone(query.trim())
            && !zones.includes(query.trim());

    const canClear = !required && (!effectiveDefault || clearToDefault);

    const select = (next: string) => {
        if (next === "" ? value !== "" : next !== displayed) onChange(next);

        setOpen(false);

        setQuery("");
    };

    return (
        <DropdownMenu
            modal={false}
            onOpenChange={(nextOpen) => {
                setOpen(nextOpen);

                if (!nextOpen) setQuery("");
            }}
            open={open}
        >
            <DropdownMenuTrigger
                aria-describedby={describedBy}
                aria-invalid={invalid}
                aria-label="Time zone"
                aria-required={required || undefined}
                className={cn(DROPDOWN_SELECT_TRIGGER_CLASS, "self-start")}
                data-size="default"
                id={id}
            >
                <span className="min-w-0 truncate">
                    {displayed || "Select a time zone"}
                </span>
                <ChevronDownIcon className="size-3.5 shrink-0" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-(--anchor-width) max-w-[min(32rem,calc(100vw-2rem))]">
                <div className="bg-popover sticky top-0 z-10 p-1 pb-2">
                    <Input
                        aria-label="Search time zones"
                        onChange={event => setQuery(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();

                                if (isValidAlertTimeZone(query.trim()))
                                    select(query.trim());
                            }

                            if (
                                !["ArrowDown", "ArrowUp", "Escape"].includes(
                                    event.key,
                                )
                            )
                                event.stopPropagation();
                        }}
                        placeholder="Search city or IANA time zone…"
                        ref={focusSearchInput}
                        value={query}
                    />
                </div>
                <DropdownMenuRadioGroup
                    onValueChange={next =>
                        select(next === "__unset" ? "" : next)}
                    value={canClear && !value ? "__unset" : displayed || undefined}
                >
                    {canClear && (
                        <DropdownMenuRadioItem value="__unset">
                            {effectiveDefault ? `Default (${effectiveDefault})` : "No time zone"}
                        </DropdownMenuRadioItem>
                    )}
                    {matches.slice(0, 80).map(zone => (
                        <DropdownMenuRadioItem key={zone} value={zone}>
                            {zone}
                        </DropdownMenuRadioItem>
                    ))}
                    {custom && (
                        <DropdownMenuRadioItem value={query.trim()}>
                            Use
                            {" "}
                            {query.trim()}
                        </DropdownMenuRadioItem>
                    )}
                </DropdownMenuRadioGroup>
                {matches.length > 80 && (
                    <p className="text-muted-foreground px-2 py-2 text-xs">
                        Showing the first 80 matches. Search to narrow the list.
                    </p>
                )}
                {matches.length === 0 && !custom && (
                    <p className="text-muted-foreground px-2 py-2 text-xs">
                        No matching time zone.
                    </p>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
