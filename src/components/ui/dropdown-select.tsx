import type { LucideIcon } from "lucide-react";

import { ChevronDownIcon } from "lucide-react";
import * as React from "react";

import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface DropdownSelectOption<T extends string = string> {
    /** Secondary text beside the label (a machine key); the row's accessible name stays the label. */
    detail?: string;
    disabled?: boolean;
    /** A multi-select heading: consecutive options of one group share it (single-choice pickers take `groups`). */
    group?: string;
    /** A decorative glyph for a single-choice selector's row and selected value. */
    icon?: LucideIcon;
    label: string;
    value: T;
}

export interface DropdownSelectGroup<T extends string = string> {
    label: string;
    options: ReadonlyArray<DropdownSelectOption<T>>;
}

/**
 * The trigger of every picker: an outlined button whose label truncates (`min-w-0 truncate`) and whose chevron never
 * shrinks (`shrink-0`), so at any width or label length the chevron stays inside the trigger's padding. 32 px, ≥ 36 px
 * below 640 px (`sm` = 28 px). The trigger has no width of its own (`w-fit`): a caller's width class sets it.
 */
export const DROPDOWN_SELECT_TRIGGER_CLASS
    = "border-input bg-input/20 dark:bg-input/30 hover:bg-input/40 dark:hover:bg-input/50 aria-expanded:bg-input/40 focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 inline-flex w-fit max-w-full min-w-0 items-center justify-between gap-1.5 rounded-md border px-2.5 text-left text-data whitespace-nowrap transition-colors outline-none focus-visible:ring-[2px] aria-invalid:ring-[2px] data-[size=default]:h-8 data-[size=sm]:h-7 max-sm:min-h-9 disabled:cursor-not-allowed disabled:opacity-50 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50";

const ITEM_CLASS = "text-data";

function OptionDetail({ children }: { children: React.ReactNode }) {
    return <span className="text-muted-foreground ml-auto truncate pl-3 font-mono text-xs" data-slot="dropdown-select-option-detail">{children}</span>;
}

/** Consecutive options of one `group` (none = an unlabelled run), in order. */
function groupRuns<T extends string>(options: ReadonlyArray<DropdownSelectOption<T>>) {
    const runs: Array<{ group: string | undefined; options: Array<DropdownSelectOption<T>> }> = [];

    for (const option of options) {
        const last = runs.at(-1);

        if (last && last.group === option.group) last.options.push(option);
        else runs.push({ group: option.group, options: [option] });
    }

    return runs;
}

const focusSearchInput = (input: HTMLInputElement | null) => {
    input?.focus();
};

/**
 * A trigger named by `aria-label` or a `<label htmlFor>` takes that name instead of its content, so the value span
 * (`valueId`) is the trigger's accessible description (`aria-describedby`): "Statement, button, Balance Sheet".
 */
function TriggerContent({
    icon: Icon,
    label,
    placeholder,
    valueId,
}: {
    icon?: LucideIcon;
    label: string | undefined;
    placeholder: boolean;
    valueId: string;
}) {
    const value = (
        <span
            className={cn(
                "min-w-0 truncate",
                placeholder && "text-muted-foreground",
            )}
            data-slot="dropdown-select-value"
            id={valueId}
        >
            {label}
        </span>
    );

    return (
        <>
            {Icon
                ? (
                        <span className="flex min-w-0 items-center gap-2">
                            <Icon aria-hidden className="text-muted-foreground size-3.5 shrink-0" data-slot="dropdown-select-option-icon" />
                            {value}
                        </span>
                    )
                : value}
            <ChevronDownIcon
                aria-hidden
                className="text-muted-foreground pointer-events-none size-3.5 shrink-0"
                data-slot="dropdown-select-chevron"
            />
        </>
    );
}

/**
 * THE single-choice picker (never a native `<select>`, never the `Select` primitive): a `DropdownMenu` whose trigger
 * shows the chosen option's label (else `placeholder`) and whose menu lists the options as radio items, the chosen one
 * checked. Arrows, Enter, Escape and typeahead come from the menu primitive; a long list scrolls inside the menu.
 * Choosing the shown value again calls nothing (as a native select). `name` adds a hidden input, so a `<form>` submits
 * the value.
 */
export function DropdownSelect<T extends string>({
    "aria-describedby": describedBy,
    "aria-label": ariaLabel,
    "aria-required": ariaRequired,
    children,
    className,
    disabled,
    groups,
    id,
    label,
    name,
    onOpenChange,
    onValueChange,
    options = [],
    placeholder,
    searchable = false,
    size = "default",
    title,
    value,
}: {
    "aria-describedby"?: string;
    /** The picker's accessible name (a `FilterField` label may name it instead, through `id`). */
    "aria-label"?: string;
    "aria-required"?: boolean;
    /** More menu content after the options (a loading or failure line). */
    "children"?: React.ReactNode;
    "className"?: string;
    "disabled"?: boolean;
    /** Labelled option groups, shown after `options`. */
    "groups"?: ReadonlyArray<DropdownSelectGroup<T>>;
    /** The trigger's id: a `<label htmlFor>` points at it. */
    "id"?: string;
    /** The trigger's text instead of the chosen option's label. */
    "label"?: string;
    "name"?: string;
    "onOpenChange"?: (open: boolean) => void;
    "onValueChange": (value: T) => void;
    "options"?: ReadonlyArray<DropdownSelectOption<T>>;
    "placeholder"?: string;
    "size"?: "default" | "sm";
    "searchable"?: boolean;
    "title"?: string;
    "value": T | undefined;
}) {
    const valueId = React.useId();

    const [open, setOpen] = React.useState(false);

    const [query, setQuery] = React.useState("");

    const normalized = query.trim().toLocaleLowerCase();

    const matches = (option: DropdownSelectOption<T>) =>
        !searchable
        || option.value === value
        || `${option.value} ${option.label}`
            .toLocaleLowerCase()
            .includes(normalized);

    const all = [
        ...options,
        ...(groups ?? []).flatMap(group => group.options),
    ];

    const chosen = all.find(option => option.value === value);

    const shown = label ?? chosen?.label;

    const item = ({ detail, disabled: itemDisabled, icon: Icon, label: itemLabel, value: itemValue }: DropdownSelectOption<T>) => (
        <DropdownMenuRadioItem
            aria-label={detail ? itemLabel : undefined}
            className={ITEM_CLASS}
            closeOnClick
            disabled={itemDisabled}
            key={itemValue}
            label={itemLabel}
            value={itemValue}
        >
            {Icon && <Icon aria-hidden className="text-muted-foreground" data-slot="dropdown-select-option-icon" />}
            {itemLabel}
            {detail && <OptionDetail>{detail}</OptionDetail>}
        </DropdownMenuRadioItem>
    );

    return (
        <>
            <DropdownMenu
                disabled={disabled}
                modal={false}
                onOpenChange={(nextOpen) => {
                    setOpen(nextOpen);

                    if (!nextOpen) setQuery("");

                    onOpenChange?.(nextOpen);
                }}
                open={open}
            >
                <DropdownMenuTrigger
                    aria-describedby={[valueId, describedBy].filter(Boolean).join(" ")}
                    aria-label={ariaLabel}
                    aria-required={ariaRequired}
                    className={cn(DROPDOWN_SELECT_TRIGGER_CLASS, className)}
                    data-size={size}
                    data-slot="dropdown-select-trigger"
                    disabled={disabled}
                    id={id}
                    title={title}
                >
                    <TriggerContent
                        icon={chosen?.icon}
                        label={shown ?? placeholder}
                        placeholder={shown === undefined}
                        valueId={valueId}
                    />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-auto max-w-[min(32rem,calc(100vw-2rem))] min-w-(--anchor-width)">
                    {searchable && (
                        <div className="bg-popover sticky top-0 z-10 p-1 pb-2">
                            <Input
                                aria-label={`Search ${ariaLabel ?? "choices"}`}
                                onChange={event =>
                                    setQuery(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                        event.preventDefault();

                                        const match = query.trim()
                                            ? (all.find(
                                                    option =>
                                                        !option.disabled
                                                        && option.value.toLocaleLowerCase()
                                                        === normalized,
                                                )
                                                ?? all.find(
                                                    option =>
                                                        !option.disabled
                                                        && `${option.value} ${option.label}`
                                                            .toLocaleLowerCase()
                                                            .includes(normalized),
                                                ))
                                            : undefined;

                                        if (match) {
                                            onValueChange(match.value);

                                            setOpen(false);

                                            setQuery("");

                                            onOpenChange?.(false);
                                        }
                                    }

                                    if (
                                        ![
                                            "ArrowDown",
                                            "ArrowUp",
                                            "Escape",
                                        ].includes(event.key)
                                    )
                                        event.stopPropagation();
                                }}
                                placeholder="Search…"
                                ref={focusSearchInput}
                                value={query}
                            />
                        </div>
                    )}
                    <DropdownMenuRadioGroup
                        onValueChange={(next: T) => {
                            if (next !== value) onValueChange(next);
                        }}
                        value={value ?? null}
                    >
                        {options.filter(matches).map(item)}
                        {groups?.map(group => (
                            <DropdownMenuGroup key={group.label}>
                                <DropdownMenuLabel>
                                    {group.label}
                                </DropdownMenuLabel>
                                {group.options.filter(matches).map(item)}
                            </DropdownMenuGroup>
                        ))}
                    </DropdownMenuRadioGroup>
                    {children}
                </DropdownMenuContent>
            </DropdownMenu>
            {name !== undefined && (
                <input name={name} type="hidden" value={value ?? ""} />
            )}
        </>
    );
}

/**
 * The several-choice picker on the same trigger: checkbox items that keep the menu open; the trigger names the one
 * choice, else "N selected", else `placeholder`.
 */
export function DropdownMultiSelect<T extends string>({
    "aria-describedby": describedBy,
    "aria-invalid": ariaInvalid,
    "aria-label": ariaLabel,
    "aria-required": ariaRequired,
    canAddCustom,
    children,
    className,
    disabled,
    id,
    onAddCustom,
    onOpenChange,
    onValueChange,
    options,
    placeholder,
    searchable = false,
    value,
}: {
    "aria-label"?: string;
    "aria-required"?: boolean;
    "aria-invalid"?: boolean;
    "aria-describedby"?: string;
    "className"?: string;
    "disabled"?: boolean;
    "id"?: string;
    "onValueChange": (value: Array<T>) => void;
    "options": ReadonlyArray<DropdownSelectOption<T>>;
    "placeholder": string;
    "value": ReadonlyArray<T>;
    "searchable"?: boolean;
    "onOpenChange"?: (open: boolean) => void;
    "children"?: React.ReactNode;
    "canAddCustom"?: (query: string) => boolean;
    "onAddCustom"?: (query: string) => void;
}) {
    const valueId = React.useId();

    const [query, setQuery] = React.useState("");

    const allOptions: Array<DropdownSelectOption<T>> = [
        ...options,
        ...value
            .filter(
                selected =>
                    !options.some(option => option.value === selected),
            )
            .map(selected => ({ label: selected, value: selected })),
    ];

    const picked = allOptions.filter(option => value.includes(option.value));

    const shown
        = picked.length === 0
            ? undefined
            : picked.length === 1
                ? picked[0].label
                : `${picked.length} selected`;

    const normalizedQuery = query.trim().toLocaleLowerCase();

    const visible = allOptions.filter(
        option =>
            !searchable
            || value.includes(option.value)
            || `${option.value} ${option.label}`
                .toLocaleLowerCase()
                .includes(normalizedQuery),
    );

    const customAvailable = Boolean(
        onAddCustom
        && query.trim()
        && (!canAddCustom || canAddCustom(query.trim()))
        && !allOptions.some(
            option => option.value.toLocaleLowerCase() === normalizedQuery,
        ),
    );

    return (
        <DropdownMenu
            disabled={disabled}
            modal={false}
            onOpenChange={(open) => {
                if (!open) setQuery("");

                onOpenChange?.(open);
            }}
        >
            <DropdownMenuTrigger
                aria-describedby={[valueId, describedBy]
                    .filter(Boolean)
                    .join(" ")}
                aria-invalid={ariaInvalid}
                aria-label={ariaLabel}
                aria-required={ariaRequired}
                className={cn(DROPDOWN_SELECT_TRIGGER_CLASS, className)}
                data-size="default"
                data-slot="dropdown-select-trigger"
                disabled={disabled}
                id={id}
            >
                <TriggerContent
                    label={shown ?? placeholder}
                    placeholder={shown === undefined}
                    valueId={valueId}
                />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-auto max-w-[min(32rem,calc(100vw-2rem))] min-w-(--anchor-width)">
                {searchable && (
                    <div className="bg-popover sticky top-0 z-10 p-1 pb-2">
                        <Input
                            aria-label={`Search ${ariaLabel ?? "choices"}`}
                            onChange={event => setQuery(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                    event.preventDefault();

                                    if (customAvailable) {
                                        onAddCustom?.(query.trim());

                                        setQuery("");
                                    }
                                }

                                if (
                                    ![
                                        "ArrowDown",
                                        "ArrowUp",
                                        "Escape",
                                    ].includes(event.key)
                                )
                                    event.stopPropagation();
                            }}
                            placeholder="Search…"
                            ref={focusSearchInput}
                            value={query}
                        />
                    </div>
                )}
                <div className="max-h-64 overflow-y-auto">
                    {groupRuns(visible).map((run, at) => (
                        <DropdownMenuGroup key={`${run.group ?? ""}-${at}`}>
                            {run.group !== undefined && <DropdownMenuLabel>{run.group}</DropdownMenuLabel>}
                            {run.options.map(option => (
                                <DropdownMenuCheckboxItem
                                    aria-label={option.detail ? option.label : undefined}
                                    checked={value.includes(option.value)}
                                    className={ITEM_CLASS}
                                    closeOnClick={false}
                                    disabled={option.disabled}
                                    key={option.value}
                                    label={option.label}
                                    onCheckedChange={checked =>
                                        onValueChange(
                                            checked
                                                ? allOptions
                                                        .filter(
                                                            candidate =>
                                                                candidate.value
                                                                === option.value
                                                                || value.includes(
                                                                    candidate.value,
                                                                ),
                                                        )
                                                        .map(
                                                            candidate =>
                                                                candidate.value,
                                                        )
                                                : value.filter(
                                                        selected =>
                                                            selected !== option.value,
                                                    ),
                                        )}
                                >
                                    {option.label}
                                    {option.detail && <OptionDetail>{option.detail}</OptionDetail>}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuGroup>
                    ))}
                    {visible.length === 0 && (
                        <p className="text-muted-foreground px-2 py-2 text-xs">
                            No matching loaded choices.
                        </p>
                    )}
                    {customAvailable && (
                        <DropdownMenuItem
                            closeOnClick={false}
                            onClick={() => {
                                onAddCustom?.(query.trim());

                                setQuery("");
                            }}
                        >
                            Add “
                            {query.trim()}
                            ”
                        </DropdownMenuItem>
                    )}
                </div>
                {children}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
