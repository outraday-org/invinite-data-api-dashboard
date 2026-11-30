import * as React from "react";
import { Input } from "@/components/ui/input";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DROPDOWN_SELECT_TRIGGER_CLASS } from "@/components/ui/dropdown-select";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const isValidAlertTimeZone = (value: string): boolean => {
    try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return Boolean(value.trim());
    } catch {
        return false;
    }
};
/** Runtime IANA names are suggestions, not a stored-value enum; valid aliases retain their spelling. */
export function AlertTimeZonePicker({
    id,
    value,
    onChange,
    required,
    effectiveDefault,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
}: {
    id: string;
    value: string;
    onChange: (value: string) => void;
    required?: boolean;
    effectiveDefault?: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
}) {
    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const displayed = value || effectiveDefault || "";
    const zones = open
        ? [
              ...new Set([
                  ...(displayed ? [displayed] : []),
                  "UTC",
                  ...(typeof Intl.supportedValuesOf === "function"
                      ? Intl.supportedValuesOf("timeZone")
                      : []),
              ]),
          ]
        : [];
    const normalized = query.trim().toLocaleLowerCase().replaceAll("_", " ");
    const matches = zones.filter((zone) =>
        zone.toLocaleLowerCase().replaceAll("_", " ").includes(normalized),
    );
    const custom =
        query.trim() &&
        isValidAlertTimeZone(query.trim()) &&
        !zones.includes(query.trim());
    const select = (next: string) => {
        if (next !== displayed) onChange(next);
        setOpen(false);
        setQuery("");
    };
    return (
        <DropdownMenu
            open={open}
            onOpenChange={(nextOpen) => {
                setOpen(nextOpen);
                if (!nextOpen) setQuery("");
            }}
            modal={false}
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
                        autoFocus
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                if (isValidAlertTimeZone(query.trim()))
                                    select(query.trim());
                            }
                            if (
                                !["Escape", "ArrowDown", "ArrowUp"].includes(
                                    event.key,
                                )
                            )
                                event.stopPropagation();
                        }}
                        placeholder="Search city or IANA time zone…"
                        value={query}
                    />
                </div>
                <DropdownMenuRadioGroup
                    onValueChange={(next) =>
                        select(next === "__unset" ? "" : next)
                    }
                    value={displayed || (required ? undefined : "__unset")}
                >
                    {!required && !effectiveDefault && (
                        <DropdownMenuRadioItem value="__unset">
                            No time zone
                        </DropdownMenuRadioItem>
                    )}
                    {matches.slice(0, 80).map((zone) => (
                        <DropdownMenuRadioItem key={zone} value={zone}>
                            {zone}
                        </DropdownMenuRadioItem>
                    ))}
                    {custom && (
                        <DropdownMenuRadioItem value={query.trim()}>
                            Use {query.trim()}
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
