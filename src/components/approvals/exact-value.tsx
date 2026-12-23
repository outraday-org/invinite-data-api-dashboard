import type { JsonValue } from "@/lib/api/types";

import { exactLines } from "@/lib/approvals/visible-text";

/**
 * A value of a change as it is sent: JSON, whole (never cut or scrolled inside a box), hidden characters written out.
 * Each line is laid out left to right on its own, so right-to-left text cannot move its neighbours.
 */
export function ExactValue({ value }: { value: JsonValue }) {
    return (
        <div className="bg-muted/60 rounded-md px-2 py-1.5 font-mono text-xs break-all whitespace-pre-wrap" data-slot="exact-value" dir="ltr">
            {exactLines(value).map((line, index) => <div dir="ltr" key={index}>{line}</div>)}
        </div>
    );
}
