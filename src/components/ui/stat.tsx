import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * A grid of label / value pairs (ui-redesign task 6) with hairlines between the cells instead of one bordered card per
 * value: 2 columns, 3 from 640 px, 4 from 1280 px. Each populated cell draws its bottom and right hairline; negative
 * margins inside a clipping frame hide the outer edges. Cells keep their column width on an incomplete final row,
 * including its trailing divider, without drawing vertical lines through empty columns.
 */
export function StatGrid({ children, className }: { children: React.ReactNode; className?: string }) {
    const cells = React.Children.toArray(children).filter(child => React.isValidElement<{ className?: string }>(child));

    return (
        <div className={cn("overflow-hidden", className)} data-slot="stat-grid">
            <dl className="-mr-px -mb-px grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
                {cells}
            </dl>
        </div>
    );
}

/** One cell of a `StatGrid`: a 12 px muted label, the 15 px value, an optional muted sub-line. */
export function Stat({ className, label, sub, value }: { className?: string; label: React.ReactNode; sub?: React.ReactNode; value: React.ReactNode }) {
    return (
        <div className={cn("flex min-w-0 flex-col gap-0.5 border-r border-b px-3 py-2.5", className)} data-slot="stat">
            <dt className="text-muted-foreground text-xs">{label}</dt>
            <dd className="text-section font-medium tabular-nums wrap-break-word">{value}</dd>
            {sub !== undefined && sub !== null && <dd className="text-muted-foreground text-xs">{sub}</dd>}
        </div>
    );
}
