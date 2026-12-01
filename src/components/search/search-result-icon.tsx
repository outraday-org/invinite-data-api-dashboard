import type { LucideIcon } from "lucide-react";

import { CheckIcon } from "lucide-react";

/** A row-owned checkbox mark; the surrounding toggle button owns interaction and accessible state. */
export function SearchResultCheckbox({ checked }: { checked: boolean }) {
    return (
        <span
            aria-hidden="true"
            className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border ${checked ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background"}`}
            data-slot="search-result-checkbox"
            data-state={checked ? "checked" : "unchecked"}
        >
            {checked ? <CheckIcon className="size-3" /> : null}
        </span>
    );
}

/** Shared search-row identity tile; no data fetching or navigation. */
export function SearchResultIcon({
    icon: Icon,
    label,
    logoUrl,
}: {
    label: string;
    logoUrl?: null | string;
    icon?: LucideIcon;
}) {
    if (Icon)
        return (
            <div className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-md">
                <Icon className="size-3.5" />
            </div>
        );

    return (
        <div className="relative size-6 shrink-0">
            <div className="bg-muted text-muted-foreground flex size-6 items-center justify-center rounded-md text-[10px] font-semibold">
                {label.slice(0, 1)}
            </div>
            {logoUrl
                ? (
                        <img
                            alt=""
                            className="absolute inset-0 size-6 rounded-md bg-background object-contain"
                            loading="lazy"
                            onError={(event) => {
                                event.currentTarget.style.display = "none";
                            }}
                            src={logoUrl}
                        />
                    )
                : null}
        </div>
    );
}
