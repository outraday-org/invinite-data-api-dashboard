import { Badge } from "@/components/ui/badge";

/** The tooltip of a preliminary period whose origin the caller does not name. */
export const PRELIMINARY_TITLE = "Preliminary: figures shown before the 10-Q / 10-K is fully calculated; the final values replace them";

/**
 * A statement table's period header: the label, and a "Preliminary" badge on a period with preliminary values
 * (`source.is_preliminary`, Data API 11.2). `note` says where they come from: the earnings release, or the new report
 * itself (`preliminaryNote`).
 */
export function PeriodHeadLabel({ label, note, preliminary }: { label: string; note?: string; preliminary?: boolean }) {
    if (!preliminary) return label;

    return (
        <span className="inline-flex items-center gap-1">
            {label}
            <Badge data-testid="preliminary-badge" title={note ? `${note.replace(/^./u, letter => letter.toUpperCase())}; the final values replace them` : PRELIMINARY_TITLE} variant="outline">Preliminary</Badge>
        </span>
    );
}
