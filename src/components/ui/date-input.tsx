import * as React from "react";

import { Input } from "./input";

/** Keep date edits local until blur so partial keyboard input never reloads a page. */
export function DateInput({ onValueCommit, value, ...props }: Omit<React.ComponentProps<typeof Input>, "defaultValue" | "onChange" | "type" | "value"> & {
    onValueCommit: (value: string) => void;
    value: string;
}) {
    const [draft, setDraft] = React.useState(value);

    const [previousValue, setPreviousValue] = React.useState(value);

    // Navigation and external filter changes replace any uncommitted edit.
    if (previousValue !== value) {
        setPreviousValue(value);

        setDraft(value);
    }

    return (
        <Input
            {...props}
            onBlur={(event) => {
                if (event.currentTarget.validity.valid && draft !== value) onValueCommit(draft);

                props.onBlur?.(event);
            }}
            onChange={event => setDraft(event.target.value)}
            type="date"
            value={draft}
        />
    );
}
