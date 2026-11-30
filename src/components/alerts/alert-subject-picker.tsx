import { LandmarkIcon, SearchIcon, XIcon } from "lucide-react";
import * as React from "react";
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
import type {
    AlertSubject,
    AlertSubjectContext,
    AlertSubjectKind,
} from "@/lib/alerts/subject-selection";
import {
    alertSubjectIdentifierKey,
    alertSubjectIdentifierOfText,
    alertSubjectIssue,
    alertSubjectKinds,
    alertSubjectLimit,
} from "@/lib/alerts/subject-selection";
import type { AlertSubjectEntry } from "@/lib/alerts/subject-selection-state";
import {
    appendSubjectEntries,
    deduplicateResolvedSubjectEntries,
    resolvedSubjectEntry,
    sameAlertSubject,
    subjectEntryMessage,
} from "@/lib/alerts/subject-selection-state";
import type { AlertSubjectLookup } from "@/lib/alerts/subject-lookup";
import { cn } from "@/lib/utils";
import { ALERT_SUBJECT_RESOLVER } from "@/lib/api/alert-subjects-metadata.gen";
import { OPERATIONS } from "@/lib/api/operations.gen";

const LABELS: Record<AlertSubjectKind, string> = {
    stock: "Stocks",
    etf: "ETFs",
    closed_end_fund: "Closed-end funds",
    etn: "ETNs",
    filer: "Institutions",
    crypto: "Crypto",
    commodity: "Commodities",
};
const BADGES: Record<AlertSubjectKind, string> = {
    stock: "Stock",
    etf: "ETF",
    closed_end_fund: "Closed-end fund",
    etn: "ETN",
    filer: "Filer",
    crypto: "Crypto",
    commodity: "Commodity",
};

/** Alert-only selection. Data services are injected; this component never mounts global/People search hooks. */
export function AlertSubjectPicker({
    entries,
    context,
    lookup,
    onChange,
    id = "alert-subjects",
    market,
    draft: suppliedDraft,
    required = false,
    error,
}: {
    entries: ReadonlyArray<AlertSubjectEntry>;
    context: AlertSubjectContext;
    lookup?: AlertSubjectLookup;
    onChange: (
        entries: Array<AlertSubjectEntry>,
        draft: string,
        selectedMarket?: "us_stock" | "crypto" | "commodity",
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
    const [searchError, setSearchError] = React.useState<string | null>(null);
    const [active, setActive] = React.useState(0);
    const [retrySearch, setRetrySearch] = React.useState(0);
    const entriesRef = React.useRef(entries);
    const onChangeRef = React.useRef(onChange);
    entriesRef.current = entries;
    onChangeRef.current = onChange;
    const mounted = React.useRef(true);
    const inFlight = React.useRef(new Map<string, string>());
    const allowed = alertSubjectKinds(context);
    const contextKey = JSON.stringify({ ...context, market });
    const priorContext = React.useRef(contextKey);
    const titleId = React.useId();
    const optionsId = React.useId();
    const inputRef = React.useRef<HTMLInputElement>(null);
    const messages = entries.map((entry, index) =>
        subjectEntryMessage(entry, context, index),
    );
    const update = (
        next: Array<AlertSubjectEntry>,
        nextDraft = draftRef.current,
        selectedMarket?: "us_stock" | "crypto" | "commodity",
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
            entriesRef.current.map((entry) => ({
                ...entry,
                status: "pending",
                error: undefined,
            })),
        );
    }, [contextKey]);
    React.useEffect(() => {
        if (!lookup) return;
        for (const [index, entry] of entries.entries()) {
            if (
                index >= alertSubjectLimit(context) ||
                entry.status !== "pending"
            )
                continue;
            const key = alertSubjectIdentifierKey(entry.input);
            if (inFlight.current.get(key) === contextKey) continue;
            inFlight.current.set(key, contextKey);
            void lookup
                .resolve(entry.input, context, entry.subject, market)
                .then((resolution) => {
                    if (
                        !mounted.current ||
                        inFlight.current.get(key) !== contextKey
                    )
                        return;
                    inFlight.current.delete(key);
                    update(
                        deduplicateResolvedSubjectEntries(
                            entriesRef.current.map((currentEntry) =>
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
                .catch((error: unknown) => {
                    if (
                        !mounted.current ||
                        inFlight.current.get(key) !== contextKey
                    )
                        return;
                    inFlight.current.delete(key);
                    update(
                        entriesRef.current.map((currentEntry) =>
                            alertSubjectIdentifierKey(currentEntry.input) ===
                            key
                                ? {
                                      ...currentEntry,
                                      status: "error",
                                      error:
                                          error instanceof Error
                                              ? error.message
                                              : "Verification unavailable. Try again.",
                                  }
                                : currentEntry,
                        ),
                    );
                });
        }
    }, [contextKey, entries, lookup]);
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
            const kinds =
                tab !== "all" && allowed.includes(tab) ? [tab] : allowed;
            void lookup
                .search(query, kinds)
                .then((results) => {
                    if (cancelled) return;
                    setHits(results);
                    setLoading(false);
                })
                .catch((error: unknown) => {
                    if (cancelled) return;
                    setHits([]);
                    setLoading(false);
                    setSearchError(
                        error instanceof Error
                            ? error.message
                            : "Search unavailable. Try again.",
                    );
                });
        }, 300);
        return () => {
            cancelled = true;
            window.clearTimeout(timeout);
        };
    }, [open, query, tab, contextKey, lookup, retrySearch]);
    const commit = (text: string) => {
        const incoming = text
            .split(/[\s,]+/u)
            .filter(Boolean)
            .map((value) => ({
                input: alertSubjectIdentifierOfText(value),
                status: "pending" as const,
            }));
        update(appendSubjectEntries(entriesRef.current, incoming), "");
    };
    const choose = (subject: AlertSubject) => {
        const input =
            /^\d{1,10}$/u.test(query.trim()) && Number(query) > 0
                ? alertSubjectIdentifierOfText(query.trim())
                : subject.kind === "filer" && subject.cik
                  ? { kind: "cik" as const, value: subject.cik }
                  : { kind: "symbol" as const, value: subject.symbol ?? "" };
        const known = { input, status: "pending" as const, subject };
        const existing = entriesRef.current.find(
            (entry) => sameAlertSubject(entry.subject, subject),
        );
        const selectedMarket =
            subject.kind === "crypto" || subject.kind === "commodity"
                ? subject.kind
                : "us_stock";
        if (existing && (!market || market === selectedMarket)) {
            update(entriesRef.current.filter((entry) => entry !== existing));
            return;
        }
        const incoming = existing
            ? { ...existing, ...known, input: existing.input }
            : known;
        update(
            alertSubjectLimit(context) === 1
                ? [incoming]
                : existing
                  ? entriesRef.current.map((entry) =>
                        entry === existing ? incoming : entry,
                    )
                  : appendSubjectEntries(entriesRef.current, [incoming]),
            draftRef.current,
            ["price", "price_move", "volume_spike", "price_reminder", "indicator", "script"].includes(context.type)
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
                                className={cn(
                                    "truncate",
                                    messages[index] &&
                                        (entry.status !== "pending" ||
                                            index >=
                                                alertSubjectLimit(context)) &&
                                        "text-destructive",
                                )}
                                aria-describedby={
                                    messages[index]
                                        ? `${id}-message-${index}`
                                        : undefined
                                }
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
                                    )
                                }
                                type="button"
                            >
                                <XIcon className="size-3" />
                            </button>
                        </span>
                    ))}
                    <input
                        aria-label="Companies and instruments"
                        aria-describedby={`${id}-help${messages.some(Boolean) ? ` ${id}-messages` : ""}${error ? ` ${id}-error` : ""}`}
                        aria-invalid={
                            messages.some(Boolean) ||
                            Boolean(error) ||
                            undefined
                        }
                        aria-required={required || undefined}
                        autoComplete="off"
                        data-slot="input-group-control"
                        className="min-w-20 flex-1 bg-transparent py-0.5 outline-none"
                        id={id}
                        onBlur={() => {
                            if (draft.trim()) commit(draft);
                        }}
                        onChange={(event) =>
                            update([...entriesRef.current], event.target.value)
                        }
                        onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return;
                            if (["Enter", ",", " "].includes(event.key)) {
                                event.preventDefault();
                                if (draft.trim()) commit(draft);
                            } else if (event.key === "Backspace" && !draft)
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
                    aria-label="Search companies and instruments"
                    aria-haspopup="dialog"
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
                    ? `Available: ${allowed.map((kind) => LABELS[kind]).join(", ")}.`
                    : "This alert type does not use companies or instruments."}{" "}
                {`Exact verification uses your API key: ${ALERT_SUBJECT_RESOLVER.credits} credit(s) per batch of up to 100 selections.`}{" "}
                {allowed.some((kind) => ["stock", "etf", "closed_end_fund", "etn"].includes(kind)) &&
                    `Instrument search: ${OPERATIONS.listInstruments.credits} credit(s) per page. `}
                {allowed.includes("filer") && `Institution search: ${OPERATIONS.listFilers.credits} credit(s) per page.`}
                {allowed.some((kind) => kind === "crypto" || kind === "commodity") && " Crypto and commodity search checks exact tickers or slugs and uses additional verification batches."}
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
                    className="flex flex-col gap-1 text-xs"
                    id={`${id}-messages`}
                    aria-live="polite"
                >
                    {entries.map((entry, index) =>
                        messages[index] ? (
                            <li
                                className={
                                    entry.status === "pending" &&
                                    index < alertSubjectLimit(context)
                                        ? "text-muted-foreground"
                                        : "text-destructive"
                                }
                                id={`${id}-message-${index}`}
                                key={alertSubjectIdentifierKey(entry.input)}
                            >
                                {messages[index]}{" "}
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
                                                                  status: "pending",
                                                                  error: undefined,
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
                        ) : null,
                    )}
                </ul>
            )}
            <Dialog
                open={open}
                onOpenChange={(nextOpen) => {
                    setOpen(nextOpen);
                    if (!nextOpen)
                        window.setTimeout(() => inputRef.current?.focus(), 0);
                }}
            >
                <DialogContent
                    aria-labelledby={titleId}
                    className="top-2 flex max-h-[min(36rem,calc(100svh-2rem))] w-[calc(100vw-2rem)] max-w-none translate-y-0 flex-col gap-3 overflow-hidden rounded-xl p-3 sm:max-w-[640px]"
                >
                    <DialogTitle id={titleId}>
                        Search companies and instruments
                    </DialogTitle>
                    <Input
                        aria-label="Search companies and instruments"
                        aria-autocomplete="list"
                        aria-controls={optionsId}
                        aria-expanded={hits.length > 0}
                        autoFocus
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={(event) => {
                            if (["ArrowDown", "ArrowUp"].includes(event.key)) {
                                event.preventDefault();
                                setActive((currentIndex) =>
                                    Math.max(
                                        0,
                                        Math.min(
                                            hits.length - 1,
                                            currentIndex +
                                                (event.key === "ArrowDown"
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
                        role="combobox"
                        value={query}
                    />
                    <TabStrip
                        aria-label="Search categories"
                        onSelect={setTab}
                        options={[
                            { value: "all" as const, label: "All" },
                            ...allowed.map((kind) => ({
                                value: kind,
                                label: LABELS[kind],
                            })),
                        ]}
                        value={
                            tab === "all" || allowed.includes(tab) ? tab : "all"
                        }
                    />
                    <div
                        className="min-h-24 overflow-y-auto"
                        id={optionsId}
                        aria-busy={loading}
                    >
                        {loading ? (
                            <p
                                className="text-muted-foreground px-2 py-3"
                                role="status"
                            >
                                Searching…
                            </p>
                        ) : searchError ? (
                            <div
                                className="text-destructive flex flex-col items-start gap-2 px-2 py-3"
                                role="alert"
                            >
                                <p>{searchError}</p>
                                <Button
                                    onClick={() =>
                                        setRetrySearch((attempt) => attempt + 1)
                                    }
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    Retry search
                                </Button>
                            </div>
                        ) : query.trim() && hits.length === 0 ? (
                            <p className="text-muted-foreground px-2 py-3">
                                No matching result.
                            </p>
                        ) : (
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
                                                    subject.symbol ??
                                                    subject.cik ??
                                                    "",
                                            },
                                            status: "found",
                                            subject,
                                        },
                                        context,
                                        0,
                                    );
                                    const selected = entries.some(
                                        (entry) =>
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
                                                eligibilityIssue !== null &&
                                                eligibilityIssue !==
                                                    "coverage_unknown" &&
                                                eligibilityIssue !==
                                                    "no_own_registrant"
                                            }
                                            key={subject.key}
                                            onClick={() => choose(subject)}
                                            type="button"
                                        >
                                            {alertSubjectLimit(context) > 1 ? (
                                                <SearchResultCheckbox
                                                    checked={selected}
                                                />
                                            ) : null}
                                            <SearchResultIcon
                                                icon={
                                                    subject.kind === "filer"
                                                        ? LandmarkIcon
                                                        : undefined
                                                }
                                                label={
                                                    subject.symbol ??
                                                    subject.name ??
                                                    ""
                                                }
                                                logoUrl={subject.logoUrl}
                                            />
                                            <span className="w-20 shrink-0 font-medium">
                                                {subject.symbol ??
                                                    `CIK ${subject.cik}`}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate">
                                                    {subject.name}
                                                </span>
                                                {eligibilityIssue &&
                                                    eligibilityIssue !==
                                                        "coverage_unknown" &&
                                                    eligibilityIssue !==
                                                        "no_own_registrant" && (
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
