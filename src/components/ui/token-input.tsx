import { XIcon } from "lucide-react";
import * as React from "react";

import { cn } from "@/lib/utils";

/** Delimiters for typed or pasted input. Phrase lists can split only on line breaks. */
export type TokenSeparators = "commas" | "commas-and-spaces" | "lines";

const SPLIT: Record<TokenSeparators, RegExp> = { "commas": /[,\n]/, "commas-and-spaces": /[\s,]+/, "lines": /\r?\n/ };

/** The entries of a list text (pure): split, trimmed, empty ones dropped — the alert form's own list rule. */
export function splitTokens(text: string, separators: TokenSeparators): Array<string> {
    return text.split(SPLIT[separators]).map(item => item.trim()).filter(Boolean);
}

/** Entries → the list text (pure): `joiner` is what the form model writes (", " or a new line). */
export function joinTokens(tokens: ReadonlyArray<string>, joiner: string): string {
    return tokens.filter(Boolean).join(joiner);
}

type TokenValue
    = | { tokens: ReadonlyArray<string>; onTokensChange: (tokens: Array<string>) => void; value?: never }
        | { value: string; onChange: (value: string) => void; tokens?: never };

/** A draft is included in the caller's value before it becomes a chip. Array-backed phrases retain their punctuation. */
export function TokenInput(props: TokenValue & {
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
    "aria-label"?: string;
    "aria-required"?: boolean;
    "className"?: string;
    "id"?: string;
    "joiner"?: string;
    "placeholder"?: string;
    "separators"?: TokenSeparators;
}) {
    const {
        "aria-describedby": describedBy,
        "aria-invalid": invalid,
        "aria-label": ariaLabel,
        "aria-required": ariaRequired,
        className,
        id,
        joiner = ", ",
        placeholder,
        separators = "commas-and-spaces",
    } = props;

    const [draft, setDraft] = React.useState("");

    const inputRef = React.useRef<HTMLInputElement>(null);

    const tokens = props.tokens ?? splitTokens(props.value, separators);

    // The draft is the value's last entry while it is being typed; a value changed from outside drops it.
    const trimmed = draft.trim();

    const draftLive = trimmed !== "" && tokens.at(-1) === trimmed;

    const chips = draftLive ? tokens.slice(0, -1) : tokens;

    const shownDraft = draftLive ? draft : "";

    const emit = (committed: ReadonlyArray<string>, nextDraft: string) => {
        setDraft(nextDraft);

        const next = [...committed, nextDraft.trim()].filter(Boolean);

        if (props.tokens !== undefined) props.onTokensChange(next);
        else props.onChange(joinTokens(next, joiner));
    };

    const onText = (text: string) => {
        if (!SPLIT[separators].test(text)) {
            emit(chips, text);

            return;
        }

        // A separator typed or pasted: every finished entry becomes a chip, the text after the last separator stays.
        const parts = text.split(SPLIT[separators]);

        const rest = parts.pop() ?? "";

        emit([...chips, ...parts.map(part => part.trim()).filter(Boolean)], rest);
    };

    const remove = (index: number) => {
        emit(chips.filter((_, at) => at !== index), shownDraft);

        inputRef.current?.focus();
    };

    return (
        <div
            className={cn(
                "border-input bg-input/20 dark:bg-input/30 flex min-h-8 w-full min-w-0 cursor-text flex-wrap items-center gap-1 rounded-md border px-1.5 py-1 transition-colors max-sm:min-h-9",
                "has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control]:focus-visible]:ring-ring/30 has-[[data-slot=input-group-control]:focus-visible]:ring-2",
                invalid && "border-destructive ring-destructive/20 dark:ring-destructive/40 ring-2",
                className,
            )}
            data-slot="token-input"
        >
            {chips.map((token, index) => (
                <span className="bg-muted inline-flex h-6 max-w-full items-center gap-0.5 rounded-sm pr-0.5 pl-1.5 text-xs" data-slot="token" key={`${token}-${index}`}>
                    <span className="truncate">{token}</span>
                    <button
                        aria-label={`Remove ${token}`}
                        className="text-muted-foreground hover:text-foreground inline-flex size-5 shrink-0 items-center justify-center rounded-sm max-sm:size-6"
                        onClick={() => remove(index)}
                        type="button"
                    >
                        <XIcon className="size-3" />
                    </button>
                </span>
            ))}
            <input
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                aria-label={ariaLabel}
                aria-required={ariaRequired}
                autoComplete="off"
                className="placeholder:text-muted-foreground h-6 min-w-24 flex-1 bg-transparent px-1 outline-none"
                data-slot="input-group-control"
                id={id}
                onBlur={() => {
                    // Leaving the field commits the draft as a chip (the value already holds it).
                    if (draftLive) setDraft("");
                }}
                onChange={event => onText(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && trimmed !== "") {
                        event.preventDefault();

                        setDraft("");
                    }
                    else if (event.key === "Backspace" && shownDraft === "" && chips.length > 0) {
                        event.preventDefault();

                        emit(chips.slice(0, -1), "");
                    }
                }}
                placeholder={chips.length === 0 ? placeholder : undefined}
                ref={inputRef}
                spellCheck={false}
                value={shownDraft}
            />
        </div>
    );
}
