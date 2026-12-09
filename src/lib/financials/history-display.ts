import type { PointInTime } from "@/lib/api/financial-history";
import type { DerivedFilingSource } from "@/lib/api/types";

import { formatDay } from "@/lib/format";

export function pointInTimeLabel(pointInTime?: null | PointInTime) {
    if (pointInTime?.filing) return `As rendered by filing ${pointInTime.filing}`;

    if (pointInTime?.as_of) return `As filed on or before ${formatDay(pointInTime.as_of)} (New York)`;

    return undefined;
}

/** A rendering's source, in the same New York calendar used by the cutoff. */
export function derivedSourceText(source?: DerivedFilingSource) {
    if (!source) return undefined;

    return [
        source.form ?? "Filing",
        formatDay(source.filed_at, "America/New_York"),
        source.accession,
        source.is_preliminary ? "Preliminary earnings release" : null,
    ].filter(Boolean).join(" · ");
}

export function exportHistory(pointInTime?: null | PointInTime) {
    if (pointInTime?.as_of) return { as_of: pointInTime.as_of };

    if (pointInTime?.filing) return { filing: pointInTime.filing };

    return undefined;
}
