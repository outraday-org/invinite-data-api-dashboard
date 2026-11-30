import { LandmarkIcon, SearchIcon, XIcon } from "lucide-react";
import * as React from "react";

import type { AlertSubjectLookup } from "@/lib/alerts/subject-lookup";
import type {
    AlertSubject,
    AlertSubjectContext,
    AlertSubjectKind,
} from "@/lib/alerts/subject-selection";
import type { AlertSubjectEntry } from "@/lib/alerts/subject-selection-state";

import { TabStrip } from "@/components/navigation/tab-strip";
import {
    SearchResultCheckbox,
    SearchResultIcon,
} from "@/components/search/search-result-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputGroup } from "@/components/ui/input-group";
import {
    alertSubjectIdentifierKey,
    alertSubjectIdentifierOfText,
    alertSubjectIssue,
    alertSubjectKinds,
    alertSubjectLimit,
} from "@/lib/alerts/subject-selection";
import {
    appendSubjectEntries,
    deduplicateResolvedSubjectEntries,
    resolvedSubjectEntry,
    sameAlertSubject,
    subjectEntryMessage,
} from "@/lib/alerts/subject-selection-state";
import { ALERT_SUBJECT_RESOLVER } from "@/lib/api/alert-subjects-metadata.gen";
import { OPERATIONS } from "@/lib/api/operations.gen";
import { cn } from "@/lib/utils";

const LABELS: Record<AlertSubjectKind, string> = {
    closed_end_fund: "Closed-end funds",
    commodity: "Commodities",
    crypto: "Crypto",
    etf: "ETFs",
    etn: "ETNs",
    filer: "Institutions",
    stock: "Stocks",
};

const BADGES: Record<AlertSubjectKind, string> = {
    closed_end_fund: "Closed-end fund",
    commodity: "Commodity",
    crypto: "Crypto",
    etf: "ETF",
    etn: "ETN",
    filer: "Filer",
    stock: "Stock",
};

/** Alert-only selection. Data services are injected; this component never mounts global/People search hooks. */
export function AlertSubjectPicker({
    context,
    draft: suppliedDraft,
    entries,
    error,
    id = "alert-subjects",
    lookup,
    market,
    onChange,
    required = false,
}: {
    entries: ReadonlyArray<AlertSubjectEntry>;
    context: AlertSubjectContext;
    lookup?: AlertSubjectLookup;
    onChange: (
        entries: Array<AlertSubjectEntry>,
        draft: string,
        selectedMarket?: "commodity" | "crypto" | "us_stock",
    ) => void;
    draft?: string;
    required?: boolean;
    error?: string;
    id?: string;
    market?: string;
}) {
    const [localDraft, setLocalDraft] = React.useState("");

    const draft = suppliedDraft ?? localDraft;

    const draftRef = React.useRef(draft);

    draftRef.current = draft;

    const [open, setOpen] = React.useState(false);

    const [query, setQuery] = React.useState("");

    const [tab, setTab] = React.useState<"all" | AlertSubjectKind>("all");

    const [hits, setHits] = React.useState<ReadonlyArray<AlertSubject>>([]);

    const [loading, setLoading] = React.useState(false);

    const [searchError, setSearchError] = React.useState<null | string>(null);

    const [active, setActive] = React.useState(0);

    const [retrySearch, setRetrySearch] = React.useState(0);

    const entriesRef = React.useRef(entries);

    const onChangeRef = React.useRef(onChange);

    entriesRef.current = entries;

    onChangeRef.current = onChange;

    const mounted = React.useRef(true);

    const inFlight = React.useRef(new Map<string, string>());

    const verificationContext = React.useMemo<AlertSubjectContext>(() => ({
        assetClass: context.assetClass,
        event: context.event,
        type: context.type,
        volumeMode: context.volumeMode,
    }), [context.assetClass, context.event, context.type, context.volumeMode]);

    const allowed = React.useMemo(() => alertSubjectKinds(verificationContext), [verificationContext]);

    const contextKey = JSON.stringify({ ...context, market });

    const priorContext = React.useRef(contextKey);

    const titleId = React.useId();

    const optionsId = React.useId();

    const inputRef = React.useRef<HTMLInputElement>(null);

    const searchInputRef = React.useRef<HTMLInputElement>(null);

    const messages = entries.map((entry, index) =>
        subjectEntryMessage(entry, context, index),
    );

    const update = (
        next: Array<AlertSubjectEntry>,
        nextDraft = draftRef.current,
        selectedMarket?: "commodity" | "crypto" | "us_stock",
    ) => {
        entriesRef.current = next;

        draftRef.current = nextDraft;

        setLocalDraft(nextDraft);

        onChangeRef.current(next, nextDraft, selectedMarket);
    };

    React.useEffect(() => {
        mounted.current = true;

        return () => {
            mounted.current = false;
        };
    }, []);

    React.useEffect(() => {
        if (priorContext.current === contextKey) return;

        priorContext.current = contextKey;

        inFlight.current.clear();

        update(
            entriesRef.current.map(entry => ({
                ...entry,
                error: undefined,
                status: "pending",
            })),
        );
    }, [contextKey]);

    React.useEffect(() => {
        if (!lookup) return;

        for (const [index, entry] of entries.entries()) {
            if (
                index >= alertSubjectLimit(verificationContext)
                || entry.status !== "pending"
            )
                continue;

            const key = alertSubjectIdentifierKey(entry.input);

            if (inFlight.current.get(key) === contextKey) continue;

            inFlight.current.set(key, contextKey);

            void lookup
                .resolve(entry.input, verificationContext, entry.subject, market)
                .then((resolution) => {
                    if (
                        !mounted.current
                        || inFlight.current.get(key) !== contextKey
                    )
                        return;

                    inFlight.current.delete(key);

                    update(
                        deduplicateResolvedSubjectEntries(
                            entriesRef.current.map(currentEntry =>
                                alertSubjectIdentifierKey(
                                    currentEntry.input,
                                ) === key
                                    ? {
                                            ...currentEntry,
                                            ...resolvedSubjectEntry(
                                                currentEntry.input,
                                                resolution,
                                            ),
                                        }
                                    : currentEntry,
                            ),
                        ),
                    );
                })
                .catch((lookupError: unknown) => {
                    if (
                        !mounted.current
                        || inFlight.current.get(key) !== contextKey
                    )
                        return;

                    inFlight.current.delete(key);

                    update(
                        entriesRef.current.map(currentEntry =>
                            alertSubjectIdentifierKey(currentEntry.input)
                            === key
                                ? {
                                        ...currentEntry,
                                        error:
                                          lookupError instanceof Error
                                              ? lookupError.message
                                              : "Verification unavailable. Try again.",
                                        status: "error",
                                    }
                                : currentEntry,
                        ),
                    );
                });
        }
    }, [contextKey, entries, lookup, market, verificationContext]);

    React.useEffect(() => {
        if (!open || !lookup || !query.trim()) {
            setHits([]);

            setLoading(false);

            return;
        }

        let cancelled = false;

        setLoading(true);

        setSearchError(null);

        setActive(0);

        const timeout = window.setTimeout(() => {
            const kinds
                = tab !== "all" && allowed.includes(tab) ? [tab] : allowed;

            void lookup
                .search(query, kinds)
                .then((results) => {
                    if (cancelled) return;

                    setHits(results);

                    setLoading(false);
                })
                .catch((lookupError: unknown) => {
                    if (cancelled) return;

                    setHits([]);

                    setLoading(false);

                    setSearchError(
                        lookupError instanceof Error
                            ? lookupError.message
                            : "Search unavailable. Try again.",
                    );
                });
        }, 300);

        return () => {
            cancelled = true;

            window.clearTimeout(timeout);
        };
    }, [open, query, tab, contextKey, lookup, retrySearch, allowed]);

    const commit = (text: string) => {
        const incoming = text
            .split(/[\s,]+/u)
            .filter(Boolean)
            .map(value => ({
                input: alertSubjectIdentifierOfText(value),
                status: "pending" as const,
            }));

        update(appendSubjectEntries(entriesRef.current, incoming), "");
    };

    const choose = (subject: AlertSubject) => {
        const input
            = /^\d{1,10}$/u.test(query.trim()) && Number(query) > 0
                ? alertSubjectIdentifierOfText(query.trim())
                : subject.kind === "filer" && subject.cik
                    ? { kind: "cik" as const, value: subject.cik }
                    : { kind: "symbol" as const, value: subject.symbol ?? "" };

        const known = { input, status: "pending" as const, subject };

        const existing = entriesRef.current.find(
            entry => sameAlertSubject(entry.subject, subject),
        );

        const selectedMarket
            = subject.kind === "crypto" || subject.kind === "commodity"
                ? subject.kind
                : "us_stock";

        if (existing && (!market || market === selectedMarket)) {
            update(entriesRef.current.filter(entry => entry !== existing));

            return;
        }

        const incoming = existing
            ? { ...existing, ...known, input: existing.input }
            : known;

        update(
            alertSubjectLimit(context) === 1
                ? [incoming]
                : existing
                    ? entriesRef.current.map(entry =>
                            entry === existing ? incoming : entry,
                        )
                    : appendSubjectEntries(entriesRef.current, [incoming]),
            draftRef.current,
            ["indicator", "price", "price_move", "price_reminder", "script", "volume_spike"].includes(context.type)
                ? selectedMarket
                : undefined,
        );

        if (alertSubjectLimit(context) === 1) setOpen(false);
    };

    return (
        <div
            className="col-span-full flex min-w-0 flex-col gap-2"
            data-field="alert-subjects"
        >
            <label className="text-sm font-medium" htmlFor={id}>
                Companies and instruments
                {required && (
                    <span
                        aria-label="Required"
                        className="text-destructive ml-1"
                    >
                        *
                    </span>
                )}
            </label>
            <div className="flex min-w-0 items-start gap-2">
                <InputGroup className="h-auto min-h-8 flex-1 flex-wrap gap-1.5 px-2 py-1 max-sm:min-h-9">
                    {entries.map((entry, index) => (
                        <span
                            className="bg-muted inline-flex max-w-full items-center gap-1 rounded px-1.5 py-0.5"
                            key={alertSubjectIdentifierKey(entry.input)}
                        >
                            <span
                                aria-describedby={
                                    messages[index]
                                        ? `${id}-message-${index}`
                                        : undefined
                                }
                                className={cn(
                                    "truncate",
                                    messages[index]
                                    && (entry.status !== "pending"
                                        || index
                                        >= alertSubjectLimit(context))
                                    && "text-destructive",
                                )}
                            >
                                {entry.input.kind === "cik"
                                    ? `CIK ${entry.input.value}`
                                    : entry.input.value}
                            </span>
                            <button
                                aria-label={`Remove ${entry.input.value}`}
                                className="text-muted-foreground hover:text-foreground shrink-0"
                                onClick={() =>
                                    update(
                                        entriesRef.current.filter(
                                            (_entry, currentIndex) =>
                                                currentIndex !== index,
                                        ),
                                    )}
                                type="button"
                            >
                                <XIcon className="size-3" />
                            </button>
                        </span>
                    ))}
                    <input
                        aria-describedby={`${id}-help${messages.some(Boolean) ? ` ${id}-messages` : ""}${error ? ` ${id}-error` : ""}`}
                        aria-invalid={
                            messages.some(Boolean)
                            || Boolean(error)
                            || undefined
                        }
                        aria-label="Companies and instruments"
                        aria-required={required || undefined}
                        autoComplete="off"
                        className="min-w-20 flex-1 bg-transparent py-0.5 outline-none"
                        data-slot="input-group-control"
                        id={id}
                        onBlur={() => {
                            if (draft.trim()) commit(draft);
                        }}
                        onChange={event =>
                            update([...entriesRef.current], event.target.value)}
                        onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return;

                            if ([" ", ",", "Enter"].includes(event.key)) {
                                event.preventDefault();

                                if (draft.trim()) commit(draft);
                            }
                            else if (event.key === "Backspace" && !draft)
                                update(entriesRef.current.slice(0, -1));
                        }}
                        onPaste={(event) => {
                            const text = event.clipboardData.getData("text");

                            if (/[\s,]/u.test(text)) {
                                event.preventDefault();

                                commit(`${draft} ${text}`);
                            }
                        }}
                        placeholder="Ticker or CIK, then Enter"
                        ref={inputRef}
                        value={draft}
                    />
                </InputGroup>
                <Button
                    aria-haspopup="dialog"
                    aria-label="Search companies and instruments"
                    className="size-8 shrink-0 max-sm:size-9"
                    onClick={() => {
                        setQuery("");

                        setTab("all");

                        setOpen(true);
                    }}
                    size="icon"
                    type="button"
                    variant="outline"
                >
                    <SearchIcon />
                </Button>
            </div>
            <p className="text-muted-foreground text-xs" id={`${id}-help`}>
                {allowed.length
                    ? `Available: ${allowed.map(kind => LABELS[kind]).join(", ")}.`
                    : "This alert type does not use companies or instruments."}
                {" "}
                {`Exact verification uses your API key: ${ALERT_SUBJECT_RESOLVER.credits} credit(s) per batch of up to 100 selections.`}
                {" "}
                {allowed.some(kind => ["closed_end_fund", "etf", "etn", "stock"].includes(kind))
                    && `Instrument search: ${OPERATIONS.listInstruments.credits} credit(s) per page. `}
                {allowed.includes("filer") && `Institution search: ${OPERATIONS.listFilers.credits} credit(s) per page.`}
                {allowed.some(kind => kind === "crypto" || kind === "commodity") && " Crypto and commodity search checks exact tickers or slugs and uses additional verification batches."}
            </p>
            {error && (
                <p
                    className="text-destructive text-xs"
                    id={`${id}-error`}
                    role="alert"
                >
                    {error}
                </p>
            )}
            {draft.trim() && (
                <p className="text-muted-foreground text-xs" role="status">
                    Press Enter to verify the entered ticker or CIK.
                </p>
            )}
            {messages.some(Boolean) && (
                <ul
                    aria-live="polite"
                    className="flex flex-col gap-1 text-xs"
                    id={`${id}-messages`}
                >
                    {entries.map((entry, index) =>
                        messages[index]
                            ? (
                                    <li
                                        className={
                                            entry.status === "pending"
                                            && index < alertSubjectLimit(context)
                                                ? "text-muted-foreground"
                                                : "text-destructive"
                                        }
                                        id={`${id}-message-${index}`}
                                        key={alertSubjectIdentifierKey(entry.input)}
                                    >
                                        {messages[index]}
                                        {" "}
                                        {entry.status === "error" && (
                                            <button
                                                className="underline"
                                                onClick={() => {
                                                    inFlight.current.delete(
                                                        alertSubjectIdentifierKey(
                                                            entry.input,
                                                        ),
                                                    );

                                                    update(
                                                        entriesRef.current.map(
                                                            (
                                                                currentEntry,
                                                                currentIndex,
                                                            ) =>
                                                                currentIndex === index
                                                                    ? {
                                                                            ...currentEntry,
                                                                            error: undefined,
                                                                            status: "pending",
                                                                        }
                                                                    : currentEntry,
                                                        ),
                                                    );
                                                }}
                                                type="button"
                                            >
                                                Retry
                                            </button>
                                        )}
                                    </li>
                                )
                            : null,
                    )}
                </ul>
            )}
            <Dialog
                onOpenChange={(nextOpen) => {
                    setOpen(nextOpen);

                    if (!nextOpen)
                        window.setTimeout(() => inputRef.current?.focus(), 0);
                }}
                open={open}
            >
                <DialogContent
                    aria-labelledby={titleId}
                    className="top-2 flex max-h-[min(36rem,calc(100svh-2rem))] w-[calc(100vw-2rem)] max-w-none translate-y-0 flex-col gap-3 overflow-hidden rounded-xl p-3 sm:max-w-[640px]"
                    initialFocus={searchInputRef}
                >
                    <DialogTitle id={titleId}>
                        Search companies and instruments
                    </DialogTitle>
                    <Input
                        aria-autocomplete="list"
                        aria-controls={optionsId}
                        aria-expanded={hits.length > 0}
                        aria-label="Search companies and instruments"
                        onChange={event => setQuery(event.target.value)}
                        onKeyDown={(event) => {
                            if (["ArrowDown", "ArrowUp"].includes(event.key)) {
                                event.preventDefault();

                                setActive(currentIndex =>
                                    Math.max(
                                        0,
                                        Math.min(
                                            hits.length - 1,
                                            currentIndex
                                            + (event.key === "ArrowDown"
                                                ? 1
                                                : -1),
                                        ),
                                    ),
                                );
                            }

                            if (event.key === "Enter") {
                                event.preventDefault();

                                if (!loading && hits[active])
                                    choose(hits[active]);
                            }
                        }}
                        placeholder="Search by ticker, company name or CIK"
                        ref={searchInputRef}
                        role="combobox"
                        value={query}
                    />
                    <TabStrip
                        aria-label="Search categories"
                        onSelect={setTab}
                        options={[
                            { label: "All", value: "all" as const },
                            ...allowed.map(kind => ({
                                label: LABELS[kind],
                                value: kind,
                            })),
                        ]}
                        value={
                            tab === "all" || allowed.includes(tab) ? tab : "all"
                        }
                    />
                    <div
                        aria-busy={loading}
                        className="min-h-24 overflow-y-auto"
                        id={optionsId}
                    >
                        {loading
                            ? (
                                    <p
                                        className="text-muted-foreground px-2 py-3"
                                        role="status"
                                    >
                                        Searching…
                                    </p>
                                )
                            : searchError
                                ? (
                                        <div
                                            className="text-destructive flex flex-col items-start gap-2 px-2 py-3"
                                            role="alert"
                                        >
                                            <p>{searchError}</p>
                                            <Button
                                                onClick={() =>
                                                    setRetrySearch(attempt => attempt + 1)}
                                                size="sm"
                                                type="button"
                                                variant="outline"
                                            >
                                                Retry search
                                            </Button>
                                        </div>
                                    )
                                : query.trim() && hits.length === 0
                                    ? (
                                            <p className="text-muted-foreground px-2 py-3">
                                                No matching result.
                                            </p>
                                        )
                                    : (
                                            <div className="flex flex-col gap-1">
                                                {hits.map((subject, index) => {
                                                    const reason = subjectEntryMessage(
                                                        {
                                                            input: {
                                                                kind:
                                                    subject.kind === "filer"
                                                        ? "cik"
                                                        : "symbol",
                                                                value:
                                                    subject.symbol
                                                    ?? subject.cik
                                                    ?? "",
                                                            },
                                                            status: "found",
                                                            subject,
                                                        },
                                                        context,
                                                        0,
                                                    );

                                                    const selected = entries.some(
                                                        entry =>
                                                            sameAlertSubject(entry.subject, subject),
                                                    );

                                                    const eligibilityIssue = alertSubjectIssue(
                                                        subject,
                                                        context,
                                                    );

                                                    return (
                                                        <button
                                                            aria-pressed={selected}
                                                            className={cn(
                                                                "hover:bg-muted flex w-full items-center gap-3 rounded-md px-2 py-2 text-left",
                                                                active === index && "bg-muted",
                                                            )}
                                                            disabled={
                                                                eligibilityIssue !== null
                                                                && eligibilityIssue
                                                                !== "coverage_unknown"
                                                                && eligibilityIssue
                                                                !== "no_own_registrant"
                                                            }
                                                            key={subject.key}
                                                            onClick={() => choose(subject)}
                                                            type="button"
                                                        >
                                                            {alertSubjectLimit(context) > 1
                                                                ? (
                                                                        <SearchResultCheckbox
                                                                            checked={selected}
                                                                        />
                                                                    )
                                                                : null}
                                                            <SearchResultIcon
                                                                icon={
                                                                    subject.kind === "filer"
                                                                        ? LandmarkIcon
                                                                        : undefined
                                                                }
                                                                label={
                                                                    subject.symbol
                                                                    ?? subject.name
                                                                    ?? ""
                                                                }
                                                                logoUrl={subject.logoUrl}
                                                            />
                                                            <span className="w-20 shrink-0 font-medium">
                                                                {subject.symbol
                                                                    ?? `CIK ${subject.cik}`}
                                                            </span>
                                                            <span className="min-w-0 flex-1">
                                                                <span className="block truncate">
                                                                    {subject.name}
                                                                </span>
                                                                {eligibilityIssue
                                                                    && eligibilityIssue
                                                                    !== "coverage_unknown"
                                                                    && eligibilityIssue
                                                                    !== "no_own_registrant" && (
                                                                    <span className="text-destructive block text-xs">
                                                                        {reason}
                                                                    </span>
                                                                )}
                                                            </span>
                                                            <Badge variant="outline">
                                                                {BADGES[subject.kind]}
                                                            </Badge>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                    </div>
                    <div className="flex justify-end">
                        <Button
                            onClick={() => setOpen(false)}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            Done
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
